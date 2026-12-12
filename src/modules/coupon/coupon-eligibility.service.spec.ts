import { randomUUID } from 'node:crypto';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import {
  catalogCategories,
  catalogProductCategories,
  catalogProducts,
} from '../../database/schema/product-catalog.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import { type Coupon, CouponRepository } from './coupon.repository.js';
import { CouponErrorCode } from './coupon.errors.js';

describe('CouponEligibilityService', () => {
  let testDb: TestDatabase;
  let service: CouponEligibilityService;
  let sequence = 0;

  const coupon = async (
    change: Partial<typeof coupons.$inferInsert> = {},
  ): Promise<Coupon> => {
    const code = `CODE${++sequence}`;
    const [row] = await testDb.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: code,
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
  const order = async (customerId: number, orderStatus: OrderStatus) => {
    const orderId = ++sequence;
    const address = {} as never;
    await testDb.db.insert(orders).values({
      orderId,
      customerId,
      customOrderNumber: `RS-${orderId}`,
      ownerKey: `customer:${customerId}`,
      idempotencyKey: `order-${orderId}`,
      orderStatus,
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
  };
  const category = async (parentId?: string, deletedAt?: Date) => {
    const id = randomUUID();
    const code = ++sequence;
    await testDb.db.insert(catalogCategories).values({
      id,
      code,
      name: `C${code}`,
      slug: `c-${code}`,
      parentId,
      deletedAt,
    });
    return id;
  };
  const product = async (categoryId?: string) => {
    const id = randomUUID();
    const code = ++sequence;
    await testDb.db
      .insert(catalogProducts)
      .values({ id, code, name: `P${code}`, slug: `p-${code}` });
    if (categoryId) {
      await testDb.db
        .insert(catalogProductCategories)
        .values({ productId: id, categoryId });
    }
    return id;
  };
  const refusal = {
    code: CouponErrorCode.CustomerNotEligible,
  };

  beforeAll(async () => {
    testDb = await createTestDatabase();
    service = new CouponEligibilityService(new CouponRepository(testDb.db));
  });
  afterAll(() => testDb.close());

  it('refuses a guest', async () => {
    await expect(
      service.assertCustomer(await coupon(), null),
    ).rejects.toMatchObject(refusal);
  });

  it('is for anyone without a customer list, else only those on it', async () => {
    const open = await coupon();
    const closed = await coupon();
    const [listed, other] = [await customer(), await customer()];
    await testDb.db
      .insert(couponCustomers)
      .values({ couponId: closed.id, customerId: listed });

    await expect(service.assertCustomer(open, other)).resolves.toBe(other);
    await expect(service.assertCustomer(closed, listed)).resolves.toBe(listed);
    await expect(service.assertCustomer(closed, other)).rejects.toMatchObject(
      refusal,
    );
  });

  it('counts any order but a cancelled one against a first-order coupon', async () => {
    const first = await coupon({ firstOrderOnly: true });
    const buyer = await customer();
    await order(buyer, OrderStatus.Cancelled);
    await expect(service.assertCustomer(first, buyer)).resolves.toBe(buyer);

    await order(buyer, OrderStatus.Pending);
    await expect(service.assertCustomer(first, buyer)).rejects.toMatchObject(
      refusal,
    );
  });

  it('matches every product, or only those listed', async () => {
    const products = [await product(), await product()];
    const specific = await coupon({
      applicabilityScope: 'SPECIFIC_PRODUCTS',
    });

    expect(await service.eligibleProducts(await coupon(), products)).toEqual(
      new Set(products),
    );
    // Nothing listed yet: nothing matches.
    expect(await service.eligibleProducts(specific, products)).toEqual(
      new Set(),
    );
    await testDb.db
      .insert(couponProducts)
      .values({ couponId: specific.id, productId: products[1] });
    expect(await service.eligibleProducts(specific, products)).toEqual(
      new Set([products[1]]),
    );
  });

  it('matches a listed category and those under it, deleted ones aside', async () => {
    const stationery = await category();
    const pens = await category(stationery);
    const gel = await category(pens);
    const removed = await category(stationery, new Date());
    const bags = await category();
    const [inRoot, deep, inRemoved, elsewhere, uncategorised] = [
      await product(stationery),
      await product(gel),
      await product(removed),
      await product(bags),
      await product(),
    ];
    const scoped = await coupon({
      applicabilityScope: 'SPECIFIC_CATEGORIES',
    });
    await testDb.db
      .insert(couponCategories)
      .values({ couponId: scoped.id, categoryId: stationery });

    expect(
      await service.eligibleProducts(scoped, [
        inRoot,
        deep,
        inRemoved,
        elsewhere,
        uncategorised,
      ]),
    ).toEqual(new Set([inRoot, deep]));
  });
});
