import { count, eq } from 'drizzle-orm';
import {
  couponRedemptions,
  coupons,
} from '../../src/database/schema/coupon.js';
import { customers } from '../../src/database/schema/customer.js';
import { orders } from '../../src/database/schema/order.js';
import {
  OrderStatus,
  ShippingStatus,
} from '../../src/modules/order/order-status.js';
import { PaymentStatus } from '../../src/modules/payment/payment-status.js';
import { TestApp } from './support/test-app.js';

const BUYERS = 20;

describe('Coupon usage limits against PostgreSQL', () => {
  let store: TestApp;
  let sequence = 0;

  const coupon = async (
    change: Partial<typeof coupons.$inferInsert>,
  ): Promise<string> => {
    const code = `RACE${++sequence}`;
    const [row] = await store.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: code,
        discountType: 'FIXED_AMOUNT',
        discountValue: '5',
        ...change,
      })
      .returning({ id: coupons.id });
    return row.id;
  };

  /** One new order each, so only the coupon is contended. */
  const attempts = async (
    couponId: string,
    customerOf: (i: number) => number,
    keyOf: (i: number) => string = () => `key-${++sequence}`,
  ) => {
    const rows = [];
    for (let i = 0; i < BUYERS; i++) {
      const orderId = ++sequence;
      const address = {} as never;
      await store.db.insert(orders).values({
        orderId,
        customOrderNumber: `RS-${orderId}`,
        ownerKey: `owner-${orderId}`,
        idempotencyKey: `order-${orderId}`,
        orderStatus: OrderStatus.Pending,
        paymentStatus: PaymentStatus.Pending,
        shippingStatus: ShippingStatus.NotYetShipped,
        paymentMethodSystemName: 'Payments.CashOnDelivery',
        paymentMethodName: 'Cash on delivery',
        shippingMethodId: 1,
        shippingMethodName: 'Standard',
        shippingAddress: address,
        billingAddress: address,
        orderSubtotal: 100,
        orderShipping: 60,
        paymentMethodAdditionalFee: 0,
        orderDiscount: 0,
        orderTotal: 160,
      });
      rows.push({
        couponId,
        customerId: customerOf(i),
        orderId,
        idempotencyKey: keyOf(i),
        couponCodeSnapshot: 'RACE',
        discountTypeSnapshot: 'FIXED_AMOUNT' as const,
        discountAmount: '5.00',
      });
    }
    // All at once, each in a transaction held open long enough to overlap.
    const results = await Promise.allSettled(
      rows.map((values) =>
        store.db.transaction(async (tx) => {
          await tx.insert(couponRedemptions).values(values);
          await new Promise((done) => setTimeout(done, 20));
        }),
      ),
    );
    return results.map((result) =>
      result.status === 'fulfilled'
        ? 'reserved'
        : (result.reason as { cause: { constraint: string } }).cause.constraint,
    );
  };

  const reserved = async (couponId: string) =>
    (
      await store.db
        .select({ value: count() })
        .from(couponRedemptions)
        .where(eq(couponRedemptions.couponId, couponId))
    )[0].value;

  beforeAll(async () => {
    store = await TestApp.start();
  });
  afterAll(async () => {
    await store.close();
  });
  beforeEach(async () => {
    await store.clear();
    await store.db
      .insert(customers)
      .values(
        Array.from({ length: BUYERS }, (_, i) => ({ customerId: i + 1 })),
      );
  });

  it('never passes the total limit when customers reserve at once', async () => {
    const id = await coupon({ totalUsageLimit: 3 });

    const results = await attempts(id, (i) => i + 1);

    expect(results.filter((r) => r === 'reserved')).toHaveLength(3);
    expect(
      results.filter((r) => r === 'coupon_total_usage_limit'),
    ).toHaveLength(BUYERS - 3);
    expect(await reserved(id)).toBe(3);
  });

  it('never passes the per-customer limit when one customer reserves at once', async () => {
    const id = await coupon({ perCustomerUsageLimit: 2 });

    const results = await attempts(id, () => 1);

    expect(results.filter((r) => r === 'reserved')).toHaveLength(2);
    expect(
      results.filter((r) => r === 'coupon_customer_usage_limit'),
    ).toHaveLength(BUYERS - 2);
    expect(await reserved(id)).toBe(2);
  });

  it('inserts once for one idempotency key sent at once', async () => {
    const id = await coupon({});

    const results = await attempts(
      id,
      () => 1,
      () => 'same-key',
    );

    expect(results.filter((r) => r === 'reserved')).toHaveLength(1);
    expect(await reserved(id)).toBe(1);
  });
});
