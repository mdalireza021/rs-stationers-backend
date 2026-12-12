import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  coupons,
} from '../../src/database/schema/coupon.js';
import { customers } from '../../src/database/schema/customer.js';
import { orders } from '../../src/database/schema/order.js';
import {
  catalogCategories,
  catalogInventoryLevels,
  catalogInventoryLocations,
  catalogProductCategories,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { ok, TestApp } from './support/test-app.js';

interface Totals {
  OrderId: number;
  SubTotal: number;
  SubTotalDiscount: number;
  Shipping: number;
  OrderTotal: number;
}

const data = (res: { body: unknown }): Totals =>
  (res.body as { Data: Totals }).Data;
const errorCode = (res: { body: unknown }): string | undefined =>
  (res.body as { ErrorCode?: string }).ErrorCode;

/**
 * Which carts a coupon reaches, through checkout over HTTP on PostgreSQL:
 * products, categories (with their subcategories), chosen customers, the start
 * date and the minimum order.
 */
describe('Coupon targeting through checkout', () => {
  let store: TestApp;
  let sequence = 0;
  /** tk 100.00 and tk 250.50, each variant also numbered by its public code. */
  let pen: { code: number; productId: string };
  let book: { code: number; productId: string };

  const product = async (price: string) => {
    const code = ++sequence;
    const productId = randomUUID();
    const variantId = randomUUID();
    await store.db
      .insert(catalogProducts)
      .values({ id: productId, code, name: `P${code}`, slug: `p-${code}` });
    await store.db.insert(catalogProductVariants).values({
      id: variantId,
      code,
      productId,
      sku: `SKU-${code}`,
      isDefault: true,
    });
    await store.db
      .insert(catalogVariantPrices)
      .values({ variantId, regularPrice: price });
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() })
      .where(eq(catalogProducts.id, productId));
    const [location] = await store.db.select().from(catalogInventoryLocations);
    await store.db
      .insert(catalogInventoryLevels)
      .values({ variantId, locationId: location.id, onHandQty: 100 });
    return { code, productId };
  };

  const category = async (parentId?: string) => {
    const code = ++sequence;
    const [row] = await store.db
      .insert(catalogCategories)
      .values({
        code,
        parentId: parentId ?? null,
        name: `C${code}`,
        slug: `c-${code}`,
      })
      .returning();
    return row;
  };

  const coupon = async (change: Partial<typeof coupons.$inferInsert> = {}) => {
    const code = `TARGET${++sequence}`;
    const [row] = await store.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: code,
        discountType: 'PERCENTAGE',
        discountValue: '10',
        status: 'ACTIVE',
        ...change,
      })
      .returning();
    return row;
  };

  const add = (token: string, variantId: number, quantity = 1) =>
    store
      .call('post', '/shoppingcart/items', { token })
      .send({ Data: { VariantId: variantId, Quantity: quantity } })
      .expect(ok);

  /** Two pens (tk 200.00) and a book (tk 250.50). */
  const shopper = async (n: number) => {
    const token = await store.customer(n);
    await add(token, pen.code, 2);
    await add(token, book.code);
    return token;
  };

  const confirm = (token: string, CouponCode: string) =>
    store.confirm(token, `targeting-${++sequence}`, { CouponCode });

  const customerId = async (n: number): Promise<number> =>
    (
      await store.db
        .select()
        .from(customers)
        .where(eq(customers.email, `customer${n}@example.com`))
    )[0].customerId;

  beforeAll(async () => {
    store = await TestApp.start();
  });
  afterAll(async () => {
    await store.close();
  });
  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    pen = await product('100.00');
    book = await product('250.50');
  });

  it('takes a product coupon off the listed product only', async () => {
    const used = await coupon({ applicabilityScope: 'SPECIFIC_PRODUCTS' });
    await store.db
      .insert(couponProducts)
      .values({ couponId: used.id, productId: pen.productId });

    const placed = data(await confirm(await shopper(1), used.code).expect(ok));

    // 10% of the two pens (200.00), not of the whole cart (450.50).
    expect(placed.SubTotal).toBe(450.5);
    expect(placed.SubTotalDiscount).toBe(20);
    expect(placed.OrderTotal).toBe(450.5 - 20 + 60);
  });

  it('refuses a product coupon when nothing in the cart is listed', async () => {
    const used = await coupon({ applicabilityScope: 'SPECIFIC_PRODUCTS' });
    await store.db
      .insert(couponProducts)
      .values({ couponId: used.id, productId: pen.productId });
    const token = await store.customer(1);
    await add(token, book.code);

    const res = await confirm(token, used.code);

    expect(res.status).toBe(422);
    expect(errorCode(res)).toBe('COUPON_PRODUCT_NOT_ELIGIBLE');
    expect(await store.db.select().from(orders)).toHaveLength(0);
  });

  it('covers the products of a category and of the categories under it', async () => {
    const parent = await category();
    const child = await category(parent.id);
    await store.db
      .insert(catalogProductCategories)
      .values({ productId: pen.productId, categoryId: child.id });
    const used = await coupon({ applicabilityScope: 'SPECIFIC_CATEGORIES' });
    await store.db
      .insert(couponCategories)
      .values({ couponId: used.id, categoryId: parent.id });

    const placed = data(await confirm(await shopper(1), used.code).expect(ok));

    expect(placed.SubTotalDiscount).toBe(20);
  });

  it('lets only the chosen customers use a customer coupon', async () => {
    const used = await coupon();
    const chosen = await shopper(1);
    const other = await shopper(2);
    await store.db
      .insert(couponCustomers)
      .values({ couponId: used.id, customerId: await customerId(1) });

    const refused = await confirm(other, used.code);
    expect(refused.status).toBe(422);
    expect(errorCode(refused)).toBe('COUPON_CUSTOMER_NOT_ELIGIBLE');

    const placed = data(await confirm(chosen, used.code).expect(ok));
    expect(placed.SubTotalDiscount).toBe(45.05);
  });

  it('refuses a coupon that has not started, and places nothing', async () => {
    const hour = 60 * 60 * 1000;
    const used = await coupon({
      startsAt: new Date(Date.now() + hour),
      expiresAt: new Date(Date.now() + 2 * hour),
    });

    const res = await confirm(await shopper(1), used.code);

    expect(res.status).toBe(422);
    expect(errorCode(res)).toBe('COUPON_NOT_STARTED');
    expect(await store.db.select().from(orders)).toHaveLength(0);
  });

  it('refuses an order below the minimum, and accepts it at the minimum', async () => {
    const used = await coupon({ minimumOrderAmount: '450.50' });
    const enough = await shopper(1);
    const short = await store.customer(2);
    await add(short, pen.code);

    const refused = await confirm(short, used.code);
    expect(refused.status).toBe(422);
    expect(errorCode(refused)).toBe('COUPON_MINIMUM_ORDER_NOT_MET');

    const placed = data(await confirm(enough, used.code).expect(ok));
    expect(placed.SubTotalDiscount).toBe(45.05);
  });
});
