import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  couponCustomers,
  couponRedemptionItems,
  couponRedemptions,
  coupons,
} from '../../src/database/schema/coupon.js';
import { customers } from '../../src/database/schema/customer.js';
import { orders } from '../../src/database/schema/order.js';
import {
  catalogInventoryLevels,
  catalogInventoryLocations,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { ExpiredDataPurger } from '../../src/modules/maintenance/expired-data-purger.service.js';
import { ok, TestApp } from './support/test-app.js';

interface Totals {
  OrderId: number;
  SubTotal: number;
  SubTotalDiscount: number;
  Shipping: number;
  OrderTotal: number;
  Discounts: { CouponCode: string | null; Amount: number }[];
}

const data = (res: { body: unknown }): Totals =>
  (res.body as { Data: Totals }).Data;
const errorCode = (res: { body: unknown }): string | undefined =>
  (res.body as { ErrorCode?: string }).ErrorCode;

/** Coupons through checkout and the order's life, over HTTP on PostgreSQL. */
describe('Checkout with coupons', () => {
  let store: TestApp;
  let admin: string;
  let sequence = 0;
  /** tk 100.00 and tk 250.50. */
  let pen: number;
  let book: number;

  const product = async (price: string): Promise<number> => {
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
    return code;
  };

  const coupon = async (change: Partial<typeof coupons.$inferInsert> = {}) => {
    const code = `CODE${++sequence}`;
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

  /** Customer `n` with two pens and a book: tk 450.50. */
  const shopper = async (n: number) => {
    const token = await store.customer(n);
    await add(token, pen, 2);
    await add(token, book);
    return token;
  };

  const summary = (token: string, CouponCode?: string) =>
    store.call('post', '/checkout/summary', { token }).send({
      Data: {
        ShippingAddressId: 1,
        PaymentMethod: 'Payments.CashOnDelivery',
        CouponCode,
      },
    });

  const confirm = (
    token: string,
    CouponCode?: string,
    key = `coupon-order-${++sequence}`,
  ) => store.confirm(token, key, { CouponCode });

  const place = async (token: string, code?: string) =>
    data(await confirm(token, code).expect(ok));

  const act = (orderId: number, action: string) =>
    store
      .call('post', `/admin/orders/${orderId}/${action}`, { token: admin })
      .expect(200);

  const uses = async (couponId: string) =>
    (
      await store.db
        .select()
        .from(couponRedemptions)
        .where(eq(couponRedemptions.couponId, couponId))
    ).map((row) => row.status);

  const savedOrder = async (orderId: number) =>
    (
      await store.db.select().from(orders).where(eq(orders.orderId, orderId))
    )[0];

  beforeAll(async () => {
    store = await TestApp.start();
  });
  afterAll(async () => {
    await store.close();
  });
  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
    pen = await product('100.00');
    book = await product('250.50');
  });

  it('shows and places the discounted totals, with a snapshot that later edits leave alone', async () => {
    const used = await coupon();
    const token = await shopper(1);
    const expected = {
      SubTotal: 450.5,
      SubTotalDiscount: 45.05,
      Shipping: 60,
      OrderTotal: 465.45,
      Discounts: [{ CouponCode: used.code, Amount: 45.05 }],
    };

    expect(data(await summary(token, used.code).expect(ok))).toMatchObject(
      expected,
    );
    // Previewing consumed nothing, and leaving the code out removes it.
    expect(await uses(used.id)).toEqual([]);
    expect(data(await summary(token).expect(ok))).toMatchObject({
      SubTotalDiscount: 0,
      OrderTotal: 510.5,
    });

    const placed = await place(token, used.code.toLowerCase());
    expect(placed).toMatchObject(expected);
    await store.db
      .update(coupons)
      .set({ discountValue: '90', status: 'INACTIVE', updatedAt: new Date() })
      .where(eq(coupons.id, used.id));

    const saved = await savedOrder(placed.OrderId);
    expect(saved.orderTotal).toBe(465.45);
    expect(saved.coupon).toEqual({
      couponId: used.id,
      code: used.code,
      name: used.code,
      discountType: 'PERCENTAGE',
      discountValue: 10,
      discountAmount: 45.05,
      shippingDiscountAmount: 0,
      items: [
        expect.objectContaining({
          lineNumber: 0,
          variantId: pen,
          quantity: 2,
          lineSubtotal: 200,
          discountAmount: 20,
        }),
        expect.objectContaining({
          lineNumber: 1,
          variantId: book,
          discountAmount: 25.05,
        }),
      ],
    });
    expect(await store.db.select().from(couponRedemptionItems)).toHaveLength(2);
    expect(await uses(used.id)).toEqual(['RESERVED']);
  });

  it.each<[string, Partial<typeof coupons.$inferInsert>, number, number]>([
    ['a fixed amount', { discountType: 'FIXED_AMOUNT' }, 440.5, 60],
    [
      'free delivery',
      { discountType: 'FREE_SHIPPING', discountValue: '0' },
      450.5,
      0,
    ],
    [
      'a capped percentage',
      { discountValue: '50', maximumDiscountAmount: '100' },
      350.5,
      60,
    ],
  ])('places %s', async (_case, change, merchandise, delivery) => {
    const used = await coupon(change);

    const placed = await place(await shopper(1), used.code);

    expect(placed.Shipping).toBe(delivery);
    expect(placed.OrderTotal).toBe(merchandise + delivery);
  });

  it('refuses with the reason and places nothing', async () => {
    const closed = await coupon();
    const token = await shopper(1);
    await store.customer(2);
    const [other] = await store.db
      .select()
      .from(customers)
      .where(eq(customers.email, 'customer2@example.com'));
    await store.db
      .insert(couponCustomers)
      .values({ couponId: closed.id, customerId: other.customerId });

    const res = await confirm(token, closed.code);

    expect(res.status).toBe(422);
    expect(errorCode(res)).toBe('COUPON_CUSTOMER_NOT_ELIGIBLE');
    expect(await store.db.select().from(orders)).toHaveLength(0);
    expect(await store.cartQuantities(token)).not.toEqual({});
  });

  it.each<[string, string[], string]>([
    ['paid on delivery', ['confirm', 'process', 'ship', 'deliver'], 'REDEEMED'],
    ['marked paid', ['markpaid'], 'REDEEMED'],
    ['cancelled', ['cancel'], 'RELEASED'],
    [
      'refused and returned',
      ['confirm', 'process', 'ship', 'return'],
      'RELEASED',
    ],
  ])('ends %s as %j: %s', async (_case, actions, status) => {
    const used = await coupon();
    const { OrderId } = await place(await shopper(1), used.code);

    for (const action of actions) await act(OrderId, action);
    expect(await uses(used.id)).toEqual([status]);

    // Repeating the last step is refused and changes nothing.
    const again = await store.call(
      'post',
      `/admin/orders/${OrderId}/${actions.at(-1)}`,
      { token: admin },
    );
    expect(again.status).toBe(409);
    expect(await uses(used.id)).toEqual([status]);
  });

  it('gives the use back to the next order once cancelled', async () => {
    const used = await coupon({ perCustomerUsageLimit: 1 });
    const token = await shopper(1);
    const first = await place(token, used.code);
    await add(token, pen);
    expect(errorCode(await confirm(token, used.code))).toBe(
      'COUPON_ALREADY_USED',
    );

    await act(first.OrderId, 'cancel');

    await place(token, used.code);
    expect((await uses(used.id)).sort()).toEqual(['RELEASED', 'RESERVED']);
  });

  it('consumes one use for a confirmation retried and sent twice at once', async () => {
    const used = await coupon({ totalUsageLimit: 5 });
    const token = await shopper(1);

    const [a, b] = await Promise.all([
      confirm(token, used.code, 'double-tap-key'),
      confirm(token, used.code, 'double-tap-key'),
    ]);
    const retry = await confirm(token, used.code, 'double-tap-key');

    expect([a.status, b.status, retry.status]).toEqual([200, 200, 200]);
    expect(new Set([a, b, retry].map((r) => data(r).OrderId)).size).toBe(1);
    expect(await uses(used.id)).toEqual(['RESERVED']);
  });

  it('gives the last use to one of the customers ordering at once', async () => {
    const used = await coupon({ totalUsageLimit: 1 });
    const tokens = [];
    for (const n of [1, 2, 3, 4]) tokens.push(await shopper(n));

    const results = await Promise.all(
      tokens.map((token) => confirm(token, used.code)),
    );

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    for (const refused of results.filter((r) => r.status !== 200)) {
      expect(errorCode(refused)).toBe('COUPON_USAGE_LIMIT_REACHED');
    }
    expect(await uses(used.id)).toEqual(['RESERVED']);
    // The losers keep their carts and no order of theirs was saved.
    expect(await store.db.select().from(orders)).toHaveLength(1);
  });

  it.each<[string, Partial<typeof coupons.$inferInsert>]>([
    ['one-per-customer', { perCustomerUsageLimit: 1 }],
    ['first-order', { firstOrderOnly: true }],
  ])(
    'lets one customer place one %s order from two devices at once',
    async (_case, change) => {
      const used = await coupon(change);
      const token = await shopper(1);

      const results = await Promise.all([
        confirm(token, used.code),
        confirm(token, used.code),
      ]);

      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(await uses(used.id)).toEqual(['RESERVED']);
      expect(await store.db.select().from(orders)).toHaveLength(1);
    },
  );

  it('marks a lapsed reservation expired in the purge job', async () => {
    const used = await coupon();
    const { OrderId } = await place(await shopper(1), used.code);
    await store.db
      .update(couponRedemptions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(couponRedemptions.orderId, OrderId));

    const result = await store.app.get(ExpiredDataPurger).purge();

    expect(result.couponReservations).toBe(1);
    expect(await uses(used.id)).toEqual(['EXPIRED']);
  });
});
