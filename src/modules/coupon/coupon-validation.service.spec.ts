import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  couponCategories,
  couponProducts,
  couponRedemptions,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import {
  catalogCategories,
  catalogProductCategories,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../database/schema/product-catalog.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { CouponCalculationService } from './coupon-calculation.service.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import {
  type CouponPreviewRequest,
  CouponValidationService,
} from './coupon-validation.service.js';
import { CouponRepository } from './coupon.repository.js';
import { CouponErrorCode } from './coupon.errors.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const BEFORE = new Date('2026-06-01T00:00:00Z');
const AFTER = new Date('2026-07-01T00:00:00Z');

describe('CouponValidationService', () => {
  let testDb: TestDatabase;
  let service: CouponValidationService;
  let sequence = 0;
  /** 100.00, on sale at 80.00 until AFTER. */
  let pen: Item;
  /** 250.50. */
  let book: Item;
  let customerId: number;

  interface Item {
    productId: string;
    variantId: string;
    code: number;
  }

  const item = async (
    regularPrice: string,
    sale: { salePrice?: string; saleEndAt?: Date } = {},
    status = 'ACTIVE',
  ): Promise<Item> => {
    const code = ++sequence;
    const productId = randomUUID();
    const variantId = randomUUID();
    await testDb.db
      .insert(catalogProducts)
      .values({ id: productId, code, name: `P${code}`, slug: `p-${code}` });
    await testDb.db.insert(catalogProductVariants).values({
      id: variantId,
      code,
      productId,
      sku: `SKU-${code}`,
      isDefault: true,
    });
    await testDb.db
      .insert(catalogVariantPrices)
      .values({ variantId, regularPrice, ...sale });
    if (status === 'ACTIVE') {
      await testDb.db
        .update(catalogProducts)
        .set({ status: 'ACTIVE', publishedAt: BEFORE })
        .where(eq(catalogProducts.id, productId));
    }
    return { productId, variantId, code };
  };
  const coupon = async (change: Partial<typeof coupons.$inferInsert> = {}) => {
    const code = `CODE${++sequence}`;
    const [row] = await testDb.db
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
  const customer = async () => {
    const id = ++sequence;
    await testDb.db.insert(customers).values({ customerId: id });
    return id;
  };
  /** A use of the coupon by an order of its own. */
  const use = async (
    couponId: string,
    by: number,
    change: Partial<typeof couponRedemptions.$inferInsert> = {},
  ) => {
    const orderId = ++sequence;
    const address = {} as never;
    await testDb.db.insert(orders).values({
      orderId,
      customerId: by,
      customOrderNumber: `RS-${orderId}`,
      ownerKey: `customer:${by}`,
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
    await testDb.db.insert(couponRedemptions).values({
      couponId,
      customerId: by,
      orderId,
      idempotencyKey: randomUUID(),
      couponCodeSnapshot: 'X',
      discountTypeSnapshot: 'PERCENTAGE',
      ...change,
    });
  };

  const preview = (code: string, change: Partial<CouponPreviewRequest> = {}) =>
    service.preview({
      codes: [code],
      customerId,
      lines: [
        { variantId: pen.code, quantity: 2 },
        { variantId: book.code, quantity: 1 },
      ],
      hasUnsupportedLines: false,
      shippingCharge: 80,
      now: NOW,
      ...change,
    });
  const refused = (
    code: string,
    expected: CouponErrorCode,
    change: Partial<CouponPreviewRequest> = {},
  ) => expect(preview(code, change)).rejects.toMatchObject({ code: expected });

  beforeAll(async () => {
    testDb = await createTestDatabase();
    const repository = new CouponRepository(testDb.db);
    service = new CouponValidationService(
      repository,
      new CouponEligibilityService(repository),
      new CouponCalculationService(),
      new CatalogLineRepository(testDb.db),
    );
    pen = await item('100.00', { salePrice: '80.00', saleEndAt: AFTER });
    book = await item('250.50');
    customerId = await customer();
  });
  afterAll(() => testDb.close());

  it('prices the cart from the database and splits the discount', async () => {
    const { id, code } = await coupon();

    expect(await preview(` ${code.toLowerCase()} `)).toEqual({
      couponId: id,
      code,
      name: code,
      description: null,
      expiresAt: null,
      discountType: 'PERCENTAGE',
      discountValue: '10.00',
      firstOrderOnly: false,
      couponUpdatedAt: expect.any(Date) as Date,
      currency: 'BDT',
      subtotal: '410.50',
      eligibleSubtotal: '410.50',
      discountAmount: '41.05',
      shippingDiscountAmount: '0.00',
      shippingPending: false,
      lines: [
        {
          lineNumber: 0,
          productId: pen.productId,
          variantId: pen.variantId,
          quantity: 2,
          lineSubtotal: '160.00',
          discountAmount: '16.00',
          eligible: true,
        },
        {
          lineNumber: 1,
          productId: book.productId,
          variantId: book.variantId,
          quantity: 1,
          lineSubtotal: '250.50',
          discountAmount: '25.05',
          eligible: true,
        },
      ],
    });
    // The sale is over: the regular price applies.
    expect((await preview(code, { now: AFTER })).subtotal).toBe('450.50');
  });

  it('discounts only the products and categories it covers', async () => {
    const byProduct = await coupon({
      applicabilityScope: 'SPECIFIC_PRODUCTS',
      discountType: 'FIXED_AMOUNT',
      discountValue: '999',
    });
    await testDb.db
      .insert(couponProducts)
      .values({ couponId: byProduct.id, productId: pen.productId });
    const byCategory = await coupon({
      applicabilityScope: 'SPECIFIC_CATEGORIES',
    });
    const categoryId = randomUUID();
    await testDb.db
      .insert(catalogCategories)
      .values({ id: categoryId, code: 1, name: 'Books', slug: 'books' });
    await testDb.db
      .insert(catalogProductCategories)
      .values({ productId: book.productId, categoryId });
    await testDb.db
      .insert(couponCategories)
      .values({ couponId: byCategory.id, categoryId });

    expect(await preview(byProduct.code)).toMatchObject({
      eligibleSubtotal: '160.00',
      discountAmount: '160.00',
      lines: [{ discountAmount: '160.00' }, { discountAmount: '0.00' }],
    });
    expect(await preview(byCategory.code)).toMatchObject({
      eligibleSubtotal: '250.50',
      discountAmount: '25.05',
    });
    await refused(byProduct.code, CouponErrorCode.ProductNotEligible, {
      lines: [{ variantId: book.code, quantity: 1 }],
    });
  });

  it('frees delivery, waits for an address, and refuses when already free', async () => {
    const { code } = await coupon({
      discountType: 'FREE_SHIPPING',
      discountValue: '0',
    });

    expect(await preview(code)).toMatchObject({
      discountAmount: '0.00',
      shippingDiscountAmount: '80.00',
    });
    expect(await preview(code, { shippingCharge: null })).toMatchObject({
      shippingDiscountAmount: '0.00',
      shippingPending: true,
    });
    await refused(code, CouponErrorCode.NotApplicable, { shippingCharge: 0 });
  });

  it('does not reveal unknown, draft or deleted codes', async () => {
    const draft = await coupon({ status: 'DRAFT' });
    const deleted = await coupon({ deletedAt: BEFORE });

    for (const code of ['NOPE', '', draft.code, deleted.code]) {
      await refused(code, CouponErrorCode.NotFound);
    }
  });

  it.each<[string, CouponErrorCode, Partial<typeof coupons.$inferInsert>]>([
    ['switched off', CouponErrorCode.Inactive, { status: 'INACTIVE' }],
    ['archived', CouponErrorCode.Inactive, { status: 'ARCHIVED' }],
    ['not started', CouponErrorCode.NotStarted, { startsAt: AFTER }],
    ['over', CouponErrorCode.Expired, { expiresAt: BEFORE }],
    ['ending right now', CouponErrorCode.Expired, { expiresAt: NOW }],
    ['in another currency', CouponErrorCode.NotApplicable, { currency: 'USD' }],
    [
      'a poisha short of the minimum',
      CouponErrorCode.MinimumOrderNotMet,
      { minimumOrderAmount: '410.51' },
    ],
  ])('refuses a coupon %s', async (_case, expected, change) => {
    await refused((await coupon(change)).code, expected);
  });

  it('accepts a coupon at the moment it starts, at exactly its minimum', async () => {
    const { code } = await coupon({
      startsAt: NOW,
      minimumOrderAmount: '410.50',
    });

    await expect(preview(code)).resolves.toBeDefined();
  });

  it('takes one coupon, said once or twice', async () => {
    const first = await coupon();
    const second = await coupon();

    await expect(
      preview(first.code, { codes: [first.code, first.code.toLowerCase()] }),
    ).resolves.toBeDefined();
    await refused(first.code, CouponErrorCode.NotApplicable, {
      codes: [first.code, second.code],
    });
  });

  it('refuses guests and, for first-order coupons, returning customers', async () => {
    const open = await coupon();
    const first = await coupon({ firstOrderOnly: true });
    const returning = await customer();
    await use(open.id, returning);

    await refused(open.code, CouponErrorCode.CustomerNotEligible, {
      customerId: null,
    });
    await refused(first.code, CouponErrorCode.CustomerNotEligible, {
      customerId: returning,
    });
  });

  it('refuses a cart it cannot price as a whole', async () => {
    const { code } = await coupon();
    const hidden = await item('10.00', {}, 'DRAFT');

    for (const change of [
      { hasUnsupportedLines: true },
      { lines: [] },
      { lines: [{ variantId: 999_999, quantity: 1 }] },
      { lines: [{ variantId: hidden.code, quantity: 1 }] },
      { lines: [{ variantId: pen.code, quantity: 0 }] },
    ]) {
      await refused(code, CouponErrorCode.NotApplicable, change);
    }
  });

  it('says whose uses ran out', async () => {
    const once = await coupon({ perCustomerUsageLimit: 1 });
    const twice = await coupon({ perCustomerUsageLimit: 2 });
    const scarce = await coupon({ totalUsageLimit: 1 });
    await use(once.id, customerId);
    await use(twice.id, customerId);
    await expect(preview(twice.code)).resolves.toBeDefined();
    await use(twice.id, customerId);
    await use(scarce.id, await customer());

    await refused(once.code, CouponErrorCode.AlreadyUsed);
    await refused(twice.code, CouponErrorCode.CustomerUsageLimitReached);
    await refused(scarce.code, CouponErrorCode.UsageLimitReached);
  });

  it('does not count lapsed uses, and reserves nothing itself', async () => {
    const { id, code } = await coupon({ totalUsageLimit: 1 });
    await use(id, await customer(), { expiresAt: BEFORE });
    const rows = () => testDb.db.select().from(couponRedemptions);
    const before = (await rows()).length;

    await preview(code);
    await preview(code);

    expect((await rows()).length).toBe(before);
  });
});
