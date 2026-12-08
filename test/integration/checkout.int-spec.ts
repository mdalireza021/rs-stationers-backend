import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import {
  DiscountLimitation,
  DiscountType,
} from '../../src/modules/discount/discount-type.js';
import { DiscountUsage } from '../../src/modules/discount/schemas/discount-usage.schema.js';
import { Discount } from '../../src/modules/discount/schemas/discount.schema.js';
import { Order } from '../../src/modules/order/schemas/order.schema.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { discountOf } from '../fixtures/discount.fixtures.js';
import { type Body, ok, statuses, TestApp } from './support/test-app.js';

const ERASER = 1003;

describe('Checkout against MongoDB', () => {
  let store: TestApp;
  const products = () => store.model<Product>(Product.name);
  const orders = () => store.model<Order>(Order.name);
  const stockOf = async (productId: number) =>
    (await products().findOne({ productId }).lean().exec())!.stockQuantity;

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
    await products().create(eraser({ stockQuantity: 3 }));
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
    expect(await orders().countDocuments().exec()).toBe(3);
  });

  it('places one order for one Idempotency-Key, however many requests race', async () => {
    await products().create(eraser());
    const [token] = await shoppers(1, 2);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => store.confirm(token, 'same-key-0001')),
    );

    // Each gets that one order, never a conflict.
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const orderIds = responses.map((r) => (r.body as Body).Data!.OrderId);
    expect(new Set(orderIds).size).toBe(1);
    expect(await orders().countDocuments().exec()).toBe(1);
    expect(await stockOf(ERASER)).toBe(498);
  });

  it('refuses a racing request that reuses the key with another body', async () => {
    await products().create(eraser());
    const [token] = await shoppers(1, 2);

    const responses = await Promise.all([
      store.confirm(token, 'same-key-0001'),
      store.confirm(token, 'same-key-0001', { CustomerNote: 'Ring twice' }),
    ]);

    // One placed the order; the other gets 422, never that order.
    expect(responses.map((r) => r.status).sort()).toEqual([200, 422]);
    const refused = responses.find((r) => r.status === 422)!;
    expect((refused.body as Body).Data).toBeNull();
    expect(await orders().countDocuments().exec()).toBe(1);
    expect(await stockOf(ERASER)).toBe(498);
  });

  it('never uses a limited coupon more often than allowed when customers check out at once', async () => {
    await products().create(eraser());
    await store.model<Discount>(Discount.name).create(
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

    const discount = await store
      .model<Discount>(Discount.name)
      .findOne({ discountId: 1 })
      .lean()
      .exec();
    expect(discount!.usageCount).toBe(2);
    expect(
      await store
        .model<DiscountUsage>(DiscountUsage.name)
        .countDocuments()
        .exec(),
    ).toBe(2);
    expect(
      await orders().countDocuments({ 'discounts.discountId': 1 }).exec(),
    ).toBe(2);
  });

  it('puts the stock and the coupon use back once when a refused parcel is returned', async () => {
    await products().create(eraser());
    await store.model<Discount>(Discount.name).create(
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
    const discount = () =>
      store
        .model<Discount>(Discount.name)
        .findOne({ discountId: 1 })
        .lean()
        .exec();
    expect(await stockOf(ERASER)).toBe(498);
    expect((await discount())!.usageCount).toBe(1);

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
    expect(await orders().findOne({ orderId }).lean().exec()).toMatchObject({
      orderStatus: 'Cancelled',
      paymentStatus: 'Voided',
      shippingStatus: 'Shipped',
      returnedAt: expect.any(Date) as unknown,
    });
    expect(await stockOf(ERASER)).toBe(500);
    expect((await discount())!.usageCount).toBe(0);
    expect(
      await store
        .model<DiscountUsage>(DiscountUsage.name)
        .countDocuments()
        .exec(),
    ).toBe(0);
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
      await products().create(eraser({ published: true }));
      const admin = await store.admin(9);
      const [token] = await shoppers(1, 2);
      await store.confirm(token, 'order-key-0001').expect(ok);

      await edit(admin).expect(ok);

      const product = await products()
        .findOne({ productId: ERASER })
        .lean()
        .exec();
      expect(product).toMatchObject({
        price: 16,
        stockQuantity: 498,
        published: true,
        seName: 'dust-free-eraser',
      });
    });

    it('never writes back stock that orders took while it was saved', async () => {
      await products().create(eraser());
      const admin = await store.admin(9);
      const tokens = await shoppers(8, 2);

      const [orders, edits] = await Promise.all([
        Promise.all(
          tokens.map((token, i) => store.confirm(token, `order-key-000${i}`)),
        ),
        Promise.all(Array.from({ length: 10 }, () => edit(admin))),
      ]);

      for (const res of orders) ok(res);
      // An edit that lost every race is refused whole, never half-saved.
      for (const res of edits) expect([200, 409]).toContain(res.status);
      expect(await stockOf(ERASER)).toBe(500 - 8 * 2);
    });
  });
});
