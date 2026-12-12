import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  couponRedemptionItems,
  couponRedemptions,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import {
  catalogProducts,
  catalogProductVariants,
} from '../../database/schema/product-catalog.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { CouponRedemptionService } from './coupon-redemption.service.js';
import type { CouponPreview } from './coupon-validation.service.js';
import { CouponErrorCode } from './coupon.errors.js';

const NOW = new Date();

describe('CouponRedemptionService', () => {
  let testDb: TestDatabase;
  let service: CouponRedemptionService;
  let sequence = 0;
  const productId = randomUUID();
  const variantId = randomUUID();

  const customer = async () => {
    const customerId = ++sequence;
    await testDb.db.insert(customers).values({ customerId });
    return customerId;
  };
  const order = async (customerId: number) => {
    const orderId = ++sequence;
    const address = {} as never;
    await testDb.db.insert(orders).values({
      orderId,
      customerId,
      customOrderNumber: `RS-${orderId}`,
      ownerKey: `customer:${customerId}`,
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
      orderTotal: 150,
    });
    return orderId;
  };
  const preview = async (
    change: Partial<typeof coupons.$inferInsert> = {},
  ): Promise<CouponPreview> => {
    const code = `CODE${++sequence}`;
    const [row] = await testDb.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: code,
        discountType: 'FIXED_AMOUNT',
        discountValue: '10',
        status: 'ACTIVE',
        ...change,
      })
      .returning();
    return {
      couponId: row.id,
      code,
      name: code,
      description: null,
      expiresAt: null,
      discountType: row.discountType,
      discountValue: row.discountValue,
      firstOrderOnly: row.firstOrderOnly,
      couponUpdatedAt: row.updatedAt,
      currency: 'BDT',
      subtotal: '100.00',
      eligibleSubtotal: '100.00',
      discountAmount: '10.00',
      shippingDiscountAmount: '0.00',
      shippingPending: false,
      lines: [
        {
          lineNumber: 0,
          productId,
          variantId,
          quantity: 1,
          lineSubtotal: '100.00',
          discountAmount: '10.00',
          eligible: true,
        },
      ],
    };
  };
  const reserve = async (
    coupon: CouponPreview,
    customerId: number,
    orderId?: number,
  ) => {
    const id = orderId ?? (await order(customerId));
    await testDb.db.transaction((tx) =>
      service.reserve(tx, {
        coupon,
        customerId,
        orderId: id,
        idempotencyKey: randomUUID(),
        now: NOW,
      }),
    );
    return id;
  };
  const statusOf = async (orderId: number) => {
    const [row] = await testDb.db
      .select()
      .from(couponRedemptions)
      .where(eq(couponRedemptions.orderId, orderId));
    return row;
  };

  beforeAll(async () => {
    testDb = await createTestDatabase();
    service = new CouponRedemptionService(testDb.db);
    await testDb.db
      .insert(catalogProducts)
      .values({ id: productId, code: 1, name: 'Pen', slug: 'pen' });
    await testDb.db.insert(catalogProductVariants).values({
      id: variantId,
      code: 1,
      productId,
      sku: 'PEN',
      isDefault: true,
    });
  });
  afterAll(() => testDb.close());

  it('reserves the use with its amounts and lines', async () => {
    const orderId = await reserve(await preview(), await customer());

    const row = await statusOf(orderId);
    expect(row).toMatchObject({
      status: 'RESERVED',
      discountAmount: '10.00',
      expiresAt: null,
    });
    const items = await testDb.db
      .select()
      .from(couponRedemptionItems)
      .where(eq(couponRedemptionItems.redemptionId, row.id));
    expect(items).toMatchObject([{ lineNumber: 0, discountAmount: '10.00' }]);
  });

  it('says which limit refused', async () => {
    const buyer = await customer();
    const scarce = await preview({ totalUsageLimit: 1 });
    const once = await preview({ perCustomerUsageLimit: 1 });
    await reserve(scarce, await customer());
    await reserve(once, buyer);

    await expect(reserve(scarce, buyer)).rejects.toMatchObject({
      code: CouponErrorCode.UsageLimitReached,
    });
    await expect(reserve(once, buyer)).rejects.toMatchObject({
      code: CouponErrorCode.CustomerUsageLimitReached,
    });
  });

  it('refuses a coupon switched off or changed since checkout read it', async () => {
    const change = async (set: Partial<typeof coupons.$inferInsert>) => {
      const read = await preview();
      await testDb.db
        .update(coupons)
        .set({ updatedAt: new Date(NOW.getTime() + 1000), ...set })
        .where(eq(coupons.id, read.couponId));
      return reserve(read, await customer());
    };

    await expect(change({ status: 'INACTIVE' })).rejects.toMatchObject({
      code: CouponErrorCode.Inactive,
    });
    await expect(change({ discountValue: '20' })).rejects.toMatchObject({
      code: CouponErrorCode.NotApplicable,
    });
  });

  it('refuses a first-order coupon on a second order', async () => {
    const buyer = await customer();
    await order(buyer);

    await expect(
      reserve(await preview({ firstOrderOnly: true }), buyer),
    ).rejects.toMatchObject({ code: CouponErrorCode.CustomerNotEligible });
  });

  it('redeems or releases once; later steps change nothing', async () => {
    const paid = await reserve(await preview(), await customer());
    const cancelled = await reserve(await preview(), await customer());
    const step = async (orderId: number) => {
      await testDb.db.transaction((tx) => service.redeem(tx, orderId, NOW));
      await testDb.db.transaction((tx) => service.release(tx, orderId));
    };
    await step(paid);
    await testDb.db.transaction((tx) => service.release(tx, cancelled));
    await step(cancelled);

    expect((await statusOf(paid)).status).toBe('REDEEMED');
    expect((await statusOf(cancelled)).status).toBe('RELEASED');
  });

  it('expires only reservations whose time has passed', async () => {
    const held = await reserve(await preview(), await customer());
    const lapsed = await reserve(await preview(), await customer());
    await testDb.db
      .update(couponRedemptions)
      .set({ expiresAt: new Date(NOW.getTime() + 50) })
      .where(eq(couponRedemptions.orderId, lapsed));

    await expect(
      service.expireOverdue(new Date(NOW.getTime() + 60_000)),
    ).resolves.toBe(1);
    expect((await statusOf(lapsed)).status).toBe('EXPIRED');
    expect((await statusOf(held)).status).toBe('RESERVED');
  });
});
