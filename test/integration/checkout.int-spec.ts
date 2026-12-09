import { count, eq, sql } from 'drizzle-orm';
import { products } from '../../src/database/schema/catalog.js';
import {
  discounts,
  discountUsageHistory,
} from '../../src/database/schema/discount.js';
import { orders } from '../../src/database/schema/order.js';
import {
  DiscountLimitation,
  DiscountType,
} from '../../src/modules/discount/discount-type.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { discountOf } from '../fixtures/discount.fixtures.js';
import { type Body, ok, statuses, TestApp } from './support/test-app.js';

const ERASER = 1003;

describe('Checkout against PostgreSQL', () => {
  let store: TestApp;
  const stockOf = async (productId: number) =>
    (
      await store.db
        .select({ stock: products.stockQuantity })
        .from(products)
        .where(eq(products.productId, productId))
    )[0].stock;
  const countOf = async (table: typeof orders | typeof discountUsageHistory) =>
    (await store.db.select({ value: count() }).from(table))[0].value;
  const orderById = async (orderId: number) =>
    (
      await store.db.select().from(orders).where(eq(orders.orderId, orderId))
    )[0];
  const discountById = async (discountId: number) =>
    (
      await store.db
        .select()
        .from(discounts)
        .where(eq(discounts.discountId, discountId))
    )[0];

  /** Customers 1..count, each with `quantity` erasers in the cart. */
  const shoppers = async (count: number, quantity: number) => {
    const tokens: string[] = [];
    for (let n = 1; n <= count; n++) {
      const token = await store.customer(n);
      await store.addToCart(token, ERASER, quantity).expect(ok);
      tokens.push(token);
    }
    return tokens;
  };

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
  });

  it('never sells more than the stock when customers check out at once', async () => {
    await store.insertProducts(eraser({ stockQuantity: 3 }));
    const tokens = await shoppers(5, 1);

    const responses = await Promise.all(
      tokens.map((token, i) => store.confirm(token, `order-key-000${i}`)),
    );

    const placed = responses.filter((r) => r.status === 200);
    expect(placed).toHaveLength(3);
    // Refused while placing (409), or by the cart check once stock ran out (400).
    for (const refused of responses.filter((r) => r.status !== 200)) {
      expect([400, 409]).toContain(refused.status);
    }
    expect(await stockOf(ERASER)).toBe(0);
    expect(await countOf(orders)).toBe(3);
  });

  it('places one order for one Idempotency-Key, however many requests race', async () => {
    await store.insertProducts(eraser());
    const [token] = await shoppers(1, 2);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => store.confirm(token, 'same-key-0001')),
    );

    // Each gets that one order, never a conflict.
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const orderIds = responses.map((r) => (r.body as Body).Data!.OrderId);
    expect(new Set(orderIds).size).toBe(1);
    expect(await countOf(orders)).toBe(1);
    expect(await stockOf(ERASER)).toBe(498);
  });

  it('refuses a racing request that reuses the key with another body', async () => {
    await store.insertProducts(eraser());
    const [token] = await shoppers(1, 2);

    const responses = await Promise.all([
      store.confirm(token, 'same-key-0001'),
      store.confirm(token, 'same-key-0001', { CustomerNote: 'Ring twice' }),
    ]);

    // One placed the order; the other gets 422, never that order.
    expect(responses.map((r) => r.status).sort()).toEqual([200, 422]);
    const refused = responses.find((r) => r.status === 422)!;
    expect((refused.body as Body).Data).toBeNull();
    expect(await countOf(orders)).toBe(1);
    expect(await stockOf(ERASER)).toBe(498);
  });

  it('never uses a limited coupon more often than allowed when customers check out at once', async () => {
    await store.insertProducts(eraser());
    await store.insertDiscount(
      discountOf({
        name: 'tk 5 off, twice only',
        discountType: DiscountType.AssignedToOrderSubTotal,
        usePercentage: false,
        discountPercentage: 0,
        discountAmount: 5,
        categoryIds: [],
        requiresCouponCode: true,
        couponCode: 'TWICE5',
        discountLimitation: DiscountLimitation.NTimesOnly,
        limitationTimes: 2,
      }),
    );
    const tokens = await shoppers(5, 2);
    for (const token of tokens) {
      await store
        .call('post', '/shoppingcart/applycoupon', { token })
        .send({ Data: { CouponCode: 'TWICE5' } })
        .expect(ok);
    }

    await Promise.all(
      tokens.map((token, i) => store.confirm(token, `order-key-000${i}`)),
    );

    expect((await discountById(1)).usageCount).toBe(2);
    expect(await countOf(discountUsageHistory)).toBe(2);
    const [withDiscount] = await store.db
      .select({ value: count() })
      .from(orders)
      .where(sql`${orders.discounts} @> '[{"discountId": 1}]'::jsonb`);
    expect(withDiscount.value).toBe(2);
  });

  it('puts the stock and the coupon use back once when a refused parcel is returned', async () => {
    await store.insertProducts(eraser());
    await store.insertDiscount(
      discountOf({
        name: 'tk 5 off, once only',
        discountType: DiscountType.AssignedToOrderSubTotal,
        usePercentage: false,
        discountPercentage: 0,
        discountAmount: 5,
        categoryIds: [],
        requiresCouponCode: true,
        couponCode: 'ONCE5',
        discountLimitation: DiscountLimitation.NTimesOnly,
        limitationTimes: 1,
      }),
    );
    const admin = await store.admin(9);
    const [token] = await shoppers(1, 2);
    await store
      .call('post', '/shoppingcart/applycoupon', { token })
      .send({ Data: { CouponCode: 'ONCE5' } })
      .expect(ok);
    const placed = await store.confirm(token, 'order-key-0001').expect(ok);
    const orderId = (placed.body as Body).Data!.OrderId as number;
    for (const action of ['confirm', 'process', 'ship']) {
      await store
        .call('post', `/admin/orders/${orderId}/${action}`, { token: admin })
        .expect(ok);
    }
    const discount = () => discountById(1);
    expect(await stockOf(ERASER)).toBe(498);
    expect((await discount()).usageCount).toBe(1);

    // Two administrators record the return at the same moment.
    const returned = await statuses(
      [1, 2].map(() =>
        store.call('post', `/admin/orders/${orderId}/return`, {
          token: admin,
        }),
      ),
    );
    await store.settle();

    expect(returned).toEqual([200, 409]);
    expect(await orderById(orderId)).toMatchObject({
      orderStatus: 'Cancelled',
      paymentStatus: 'Voided',
      shippingStatus: 'Shipped',
      returnedAt: expect.any(Date) as unknown,
    });
    expect(await stockOf(ERASER)).toBe(500);
    expect((await discount()).usageCount).toBe(0);
    expect(await countOf(discountUsageHistory)).toBe(0);
    expect(
      store.emails.sent.filter(({ subject }) =>
        /came back to us/.test(subject),
      ),
    ).toHaveLength(1);
  });

  describe('an admin editing a product', () => {
    const edit = (token: string) =>
      store
        .call('put', `/admin/products/${ERASER}`, { token })
        .send({ name: 'Dust-Free Eraser', price: 16 });

    it('keeps the stock, published flag and seName the form leaves out', async () => {
      await store.insertProducts(eraser({ published: true }));
      const admin = await store.admin(9);
      const [token] = await shoppers(1, 2);
      await store.confirm(token, 'order-key-0001').expect(ok);

      await edit(admin).expect(ok);

      const [product] = await store.db
        .select()
        .from(products)
        .where(eq(products.productId, ERASER));
      expect(product).toMatchObject({
        price: 16,
        stockQuantity: 498,
        published: true,
        seName: 'dust-free-eraser',
      });
    });

    it('never writes back stock that orders took while it was saved', async () => {
      await store.insertProducts(eraser());
      const admin = await store.admin(9);
      const tokens = await shoppers(8, 2);

      const [placed, edits] = await Promise.all([
        Promise.all(
          tokens.map((token, i) => store.confirm(token, `order-key-000${i}`)),
        ),
        Promise.all(Array.from({ length: 10 }, () => edit(admin))),
      ]);

      for (const res of placed) ok(res);
      // An edit that lost every race is refused whole, never half-saved.
      for (const res of edits) expect([200, 409]).toContain(res.status);
      expect(await stockOf(ERASER)).toBe(500 - 8 * 2);
    });
  });
});
