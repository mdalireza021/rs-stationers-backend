import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import {
  OrderStatus,
  ShippingStatus,
} from '../../modules/order/order-status.js';
import { PaymentStatus } from '../../modules/payment/payment-status.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../testing/test-database.js';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  couponRedemptionItems,
  couponRedemptions,
  coupons,
} from './coupon.js';
import { customers } from './customer.js';
import { orders } from './order.js';
import {
  catalogCategories,
  catalogProducts,
  catalogProductVariants,
} from './product-catalog.js';

type NewCoupon = typeof coupons.$inferInsert;
type NewRedemption = typeof couponRedemptions.$inferInsert;

const past = new Date('2020-01-01T00:00:00Z');
const future = new Date('2100-01-01T00:00:00Z');

/** The name of the constraint a write broke. */
async function violation(write: PromiseLike<unknown>): Promise<string> {
  try {
    await write;
  } catch (error) {
    const { cause } = error as { cause?: { constraint?: string } };
    return cause?.constraint ?? (error as Error).message;
  }
  throw new Error('The write was accepted');
}

describe('coupon tables', () => {
  let testDb: TestDatabase;
  let sequence = 0;

  const coupon = async (change: Partial<NewCoupon> = {}) => {
    const code = `SAVE${++sequence}`;
    const [row] = await testDb.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: 'Ten percent',
        discountType: 'PERCENTAGE',
        discountValue: '10',
        ...change,
      })
      .returning();
    return row;
  };
  const customer = async () => {
    const customerId = ++sequence;
    await testDb.db.insert(customers).values({ customerId });
    return customerId;
  };
  const order = async () => {
    const orderId = ++sequence;
    const address = {} as never;
    await testDb.db.insert(orders).values({
      orderId,
      customOrderNumber: `RS-${orderId}`,
      ownerKey: 'customer:1',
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
    return orderId;
  };
  const redemption = async (
    couponId: string,
    change: Partial<NewRedemption> = {},
  ): Promise<NewRedemption> => ({
    couponId,
    customerId: change.customerId ?? (await customer()),
    orderId: change.orderId ?? (await order()),
    idempotencyKey: randomUUID(),
    couponCodeSnapshot: 'SAVE',
    discountTypeSnapshot: 'PERCENTAGE',
    discountAmount: '10.00',
    ...change,
  });
  const reserve = async (
    couponId: string,
    change: Partial<NewRedemption> = {},
  ) => {
    const [row] = await testDb.db
      .insert(couponRedemptions)
      .values(await redemption(couponId, change))
      .returning();
    return row;
  };
  const refused = async (
    couponId: string,
    change: Partial<NewRedemption> = {},
  ) => {
    const values = await redemption(couponId, change);
    return violation(testDb.db.insert(couponRedemptions).values(values));
  };
  const update = (id: string, change: Partial<NewRedemption>) =>
    testDb.db
      .update(couponRedemptions)
      .set(change)
      .where(eq(couponRedemptions.id, id));

  beforeAll(async () => {
    testDb = await createTestDatabase();
  });
  afterAll(() => testDb.close());

  it('keeps codes unique after trimming and ignoring case, even once deleted', async () => {
    await coupon({
      code: ' Eid-25 ',
      normalizedCode: 'EID-25',
      deletedAt: new Date(),
    });

    expect(
      await violation(coupon({ code: 'eid-25', normalizedCode: 'EID-25' })),
    ).toBe('coupons_normalized_code_uq');
  });

  it.each<[string, Partial<NewCoupon>, string]>([
    [
      'a code that is not normalized',
      { code: 'abc', normalizedCode: 'abc' },
      'coupons_normalized_code_check',
    ],
    ['a blank name', { name: ' ' }, 'coupons_name_check'],
    [
      'over 100 percent',
      { discountValue: '101' },
      'coupons_discount_value_check',
    ],
    [
      'free shipping with a value',
      { discountType: 'FREE_SHIPPING', discountValue: '5' },
      'coupons_discount_value_check',
    ],
    [
      'a fixed amount of nothing',
      { discountType: 'FIXED_AMOUNT', discountValue: '0' },
      'coupons_discount_value_check',
    ],
    [
      'a cap on a fixed amount',
      { discountType: 'FIXED_AMOUNT', maximumDiscountAmount: '5' },
      'coupons_maximum_discount_check',
    ],
    [
      'a negative minimum order',
      { minimumOrderAmount: '-1' },
      'coupons_minimum_order_check',
    ],
    ['a limit of zero', { totalUsageLimit: 0 }, 'coupons_total_limit_check'],
    [
      'more uses per customer than in all',
      { totalUsageLimit: 1, perCustomerUsageLimit: 2 },
      'coupons_customer_limit_check',
    ],
    [
      'an end before the start',
      { startsAt: future, expiresAt: past },
      'coupons_dates_check',
    ],
    ['stacking', { isStackable: true }, 'coupons_stacking_check'],
  ])('refuses %s', async (_case, change, constraint) => {
    expect(await violation(coupon(change))).toBe(constraint);
  });

  it('stops at the total limit, counting reserved and redeemed uses', async () => {
    const { id } = await coupon({ totalUsageLimit: 2 });
    await reserve(id);
    const second = await reserve(id);
    await update(second.id, { status: 'REDEEMED', redeemedAt: new Date() });

    expect(await refused(id)).toBe('coupon_total_usage_limit');
  });

  it('stops at the per-customer limit without affecting others', async () => {
    const { id } = await coupon({ perCustomerUsageLimit: 1 });
    const buyer = await customer();
    await reserve(id, { customerId: buyer });

    expect(await refused(id, { customerId: buyer })).toBe(
      'coupon_customer_usage_limit',
    );
    await reserve(id);
  });

  it('frees the place of a released or lapsed reservation', async () => {
    const { id } = await coupon({ totalUsageLimit: 1 });
    const first = await reserve(id);
    await update(first.id, { status: 'RELEASED' });
    // Lapsed, though nothing has marked it EXPIRED yet.
    await reserve(id, { expiresAt: past });
    await reserve(id);

    expect(await refused(id)).toBe('coupon_total_usage_limit');
  });

  it('only moves a redemption forward', async () => {
    const { id } = await coupon();
    const released = await reserve(id);
    await update(released.id, { status: 'RELEASED' });
    const lapsed = await reserve(id, { expiresAt: past });
    const transition = 'coupon_redemption_transition';

    expect(await violation(update(released.id, { status: 'RESERVED' }))).toBe(
      transition,
    );
    expect(
      await violation(
        update(lapsed.id, { status: 'REDEEMED', redeemedAt: new Date() }),
      ),
    ).toBe(transition);
    expect(await violation(update(lapsed.id, { expiresAt: future }))).toBe(
      transition,
    );
    expect(await refused(id, { status: 'RELEASED' })).toBe(transition);
    await update(lapsed.id, { status: 'EXPIRED' });
  });

  it('keeps a redemption on its coupon, customer and order', async () => {
    const { id } = await coupon();
    const row = await reserve(id);

    expect(
      await violation(update(row.id, { customerId: await customer() })),
    ).toBe('coupon_redemption_owner');
  });

  it('refuses to reserve in a repeatable read transaction', async () => {
    const { id } = await coupon();
    const values = await redemption(id);

    await expect(
      testDb.db.transaction(
        (tx) => tx.insert(couponRedemptions).values(values),
        { isolationLevel: 'repeatable read' },
      ),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('repeatable read') as string },
    });
  });

  it('takes one coupon per order and one redemption per idempotency key', async () => {
    const first = await coupon();
    const other = await coupon();
    const row = await reserve(first.id);

    expect(await refused(other.id, { orderId: row.orderId })).toBe(
      'coupon_redemptions_active_order_uq',
    );
    expect(
      await refused(other.id, {
        customerId: row.customerId,
        idempotencyKey: row.idempotencyKey,
      }),
    ).toBe('coupon_redemptions_idempotency_uq');
    // Released, it frees the order for another coupon, not for itself again.
    await update(row.id, { status: 'RELEASED' });
    expect(await refused(first.id, { orderId: row.orderId })).toBe(
      'coupon_redemptions_coupon_order_uq',
    );
    await reserve(other.id, { orderId: row.orderId });
  });

  it('marks the redemption time exactly when redeemed, with no negative amount', async () => {
    const { id } = await coupon();
    const row = await reserve(id);

    expect(await violation(update(row.id, { status: 'REDEEMED' }))).toBe(
      'coupon_redemptions_redeemed_check',
    );
    expect(await refused(id, { shippingDiscountAmount: '-1' })).toBe(
      'coupon_redemptions_amounts_check',
    );
  });

  it('protects what is in use and removes only what belongs to a row', async () => {
    const { db } = testDb;
    const [categoryId, productId, variantId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    await db
      .insert(catalogCategories)
      .values({ id: categoryId, code: 1, name: 'Pens', slug: 'pens' });
    await db
      .insert(catalogProducts)
      .values({ id: productId, code: 1, name: 'Pen', slug: 'pen' });
    await db.insert(catalogProductVariants).values({
      id: variantId,
      code: 1,
      productId,
      sku: 'PEN-1',
      isDefault: true,
    });
    const used = await coupon();
    const unused = await coupon();
    const buyer = await customer();
    await db.insert(couponProducts).values({ couponId: unused.id, productId });
    await db
      .insert(couponCategories)
      .values({ couponId: unused.id, categoryId });
    await db
      .insert(couponCustomers)
      .values({ couponId: unused.id, customerId: buyer });
    const row = await reserve(used.id, { customerId: buyer });
    const item = {
      redemptionId: row.id,
      lineNumber: 0,
      productId,
      variantId,
      quantity: 1,
      lineSubtotal: '100.00',
      discountAmount: '10.00',
    };
    await db.insert(couponRedemptionItems).values(item);

    expect(
      await violation(
        db
          .insert(couponRedemptionItems)
          .values({ ...item, lineNumber: 1, discountAmount: '101.00' }),
      ),
    ).toBe('coupon_redemption_items_amounts_check');
    for (const kept of [
      db.delete(coupons).where(eq(coupons.id, used.id)),
      db.delete(catalogProducts).where(eq(catalogProducts.id, productId)),
      db.delete(catalogCategories).where(eq(catalogCategories.id, categoryId)),
      db.delete(customers).where(eq(customers.customerId, buyer)),
      db.delete(orders).where(eq(orders.orderId, row.orderId)),
    ]) {
      expect(await violation(kept)).toMatch(/_fk$|_check$/);
    }

    await db.delete(coupons).where(eq(coupons.id, unused.id));
    await db.delete(couponRedemptions).where(eq(couponRedemptions.id, row.id));
    const left = await db.execute(
      sql`select (select count(*) from coupon_products) + (select count(*) from coupon_categories) + (select count(*) from coupon_customers) + (select count(*) from coupon_redemption_items) as n`,
    );
    expect(left).toMatchObject({ rows: [{ n: 0 }] });
  });
});
