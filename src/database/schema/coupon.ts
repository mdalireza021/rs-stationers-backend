/**
 * Coupons: what they take off, who and what they apply to, and each use.
 *
 * Usage limits are enforced by a trigger on `coupon_redemptions` (migration
 * `0018`), which locks the coupon and counts its active redemptions, so no
 * counter column exists to drift. The same trigger keeps a redemption's
 * status moving forward only.
 *
 * Products and categories are those of the new catalog. A coupon applies to
 * signed-in customers only, and an order takes at most one.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz } from './common.js';
import { customers } from './customer.js';
import { orders } from './order.js';
import {
  catalogCategories,
  catalogProducts,
  catalogProductVariants,
} from './product-catalog.js';

export const COUPON_DISCOUNT_TYPES = [
  'PERCENTAGE',
  'FIXED_AMOUNT',
  'FREE_SHIPPING',
] as const;
export type CouponDiscountType = (typeof COUPON_DISCOUNT_TYPES)[number];

export const COUPON_APPLICABILITY_SCOPES = [
  'ALL_PRODUCTS',
  'SPECIFIC_PRODUCTS',
  'SPECIFIC_CATEGORIES',
] as const;
export type CouponApplicabilityScope =
  (typeof COUPON_APPLICABILITY_SCOPES)[number];

export const COUPON_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'INACTIVE',
  'ARCHIVED',
] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

/** RESERVED and REDEEMED count against the limits; the others do not. */
export const COUPON_REDEMPTION_STATUSES = [
  'RESERVED',
  'REDEEMED',
  'RELEASED',
  'EXPIRED',
] as const;
export type CouponRedemptionStatus =
  (typeof COUPON_REDEMPTION_STATUSES)[number];

const id = () => uuid('id').primaryKey().defaultRandom();
/** Exact decimals, read and written as strings. */
const money = (name: string) => numeric(name, { precision: 12, scale: 2 });
const currency = () => text('currency').notNull().default('BDT');

export const coupons = pgTable(
  'coupons',
  {
    id: id(),
    /** As the administrator wrote it. */
    code: text('code').notNull(),
    /** What customers' input is matched against: trimmed and upper case. */
    normalizedCode: text('normalized_code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    discountType: text('discount_type').$type<CouponDiscountType>().notNull(),
    /** A percentage or an amount, by type; 0 for free shipping. */
    discountValue: money('discount_value').notNull().default('0'),
    currency: currency(),
    minimumOrderAmount: money('minimum_order_amount').notNull().default('0'),
    /** The most a percentage coupon takes off; null for no cap. */
    maximumDiscountAmount: money('maximum_discount_amount'),
    /** Null for unlimited. */
    totalUsageLimit: integer('total_usage_limit'),
    perCustomerUsageLimit: integer('per_customer_usage_limit'),
    startsAt: tstz('starts_at'),
    expiresAt: tstz('expires_at'),
    firstOrderOnly: boolean('first_order_only').notNull().default(false),
    applicabilityScope: text('applicability_scope')
      .$type<CouponApplicabilityScope>()
      .notNull()
      .default('ALL_PRODUCTS'),
    status: text('status').$type<CouponStatus>().notNull().default('DRAFT'),
    isStackable: boolean('is_stackable').notNull().default(false),
    /** Listed to customers; a coupon that is not still works when typed. */
    isPublic: boolean('is_public').notNull().default(false),
    createdBy: integer('created_by').references(() => customers.customerId, {
      onDelete: 'restrict',
    }),
    updatedBy: integer('updated_by').references(() => customers.customerId, {
      onDelete: 'restrict',
    }),
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    // Archived and deleted coupons keep their codes, which are never reused.
    unique('coupons_normalized_code_uq').on(t.normalizedCode),
    check(
      'coupons_normalized_code_check',
      sql`${t.normalizedCode} = upper(btrim(${t.code})) and ${t.normalizedCode} ~ '^[A-Z0-9_-]{3,50}$'`,
    ),
    check('coupons_name_check', sql`btrim(${t.name}) <> ''`),
    check(
      'coupons_discount_type_check',
      sql`${t.discountType} in ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_SHIPPING')`,
    ),
    check(
      'coupons_discount_value_check',
      sql`case ${t.discountType} when 'PERCENTAGE' then ${t.discountValue} > 0 and ${t.discountValue} <= 100 when 'FIXED_AMOUNT' then ${t.discountValue} > 0 else ${t.discountValue} = 0 end`,
    ),
    check(
      'coupons_maximum_discount_check',
      sql`${t.maximumDiscountAmount} is null or (${t.maximumDiscountAmount} > 0 and ${t.discountType} = 'PERCENTAGE')`,
    ),
    check('coupons_minimum_order_check', sql`${t.minimumOrderAmount} >= 0`),
    check('coupons_total_limit_check', sql`${t.totalUsageLimit} > 0`),
    check(
      'coupons_customer_limit_check',
      sql`${t.perCustomerUsageLimit} > 0 and ${t.perCustomerUsageLimit} <= coalesce(${t.totalUsageLimit}, ${t.perCustomerUsageLimit})`,
    ),
    check('coupons_dates_check', sql`${t.expiresAt} > ${t.startsAt}`),
    check('coupons_currency_check', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      'coupons_scope_check',
      sql`${t.applicabilityScope} in ('ALL_PRODUCTS', 'SPECIFIC_PRODUCTS', 'SPECIFIC_CATEGORIES')`,
    ),
    check(
      'coupons_status_check',
      sql`${t.status} in ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED')`,
    ),
    // Until stacking is built.
    check('coupons_stacking_check', sql`not ${t.isStackable}`),
    index('coupons_status_created_idx')
      .on(t.status, t.createdAt)
      .where(sql`${t.deletedAt} is null`),
  ],
);

const couponId = () =>
  uuid('coupon_id')
    .notNull()
    .references(() => coupons.id, { onDelete: 'cascade' });

/** The products of a SPECIFIC_PRODUCTS coupon. */
export const couponProducts = pgTable(
  'coupon_products',
  {
    couponId: couponId(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({
      name: 'coupon_products_pk',
      columns: [t.couponId, t.productId],
    }),
    index('coupon_products_product_idx').on(t.productId),
  ],
);

/** The categories of a SPECIFIC_CATEGORIES coupon. */
export const couponCategories = pgTable(
  'coupon_categories',
  {
    couponId: couponId(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => catalogCategories.id, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({
      name: 'coupon_categories_pk',
      columns: [t.couponId, t.categoryId],
    }),
    index('coupon_categories_category_idx').on(t.categoryId),
  ],
);

/** The only customers who may use the coupon; no rows means every customer. */
export const couponCustomers = pgTable(
  'coupon_customers',
  {
    couponId: couponId(),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.customerId, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({
      name: 'coupon_customers_pk',
      columns: [t.couponId, t.customerId],
    }),
    index('coupon_customers_customer_idx').on(t.customerId),
  ],
);

/**
 * One coupon on one order: reserved when the order is placed, redeemed when it
 * is delivered, released when it is cancelled or refused.
 */
export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: id(),
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => coupons.id, { onDelete: 'restrict' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.customerId, { onDelete: 'restrict' }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.orderId, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    status: text('status')
      .$type<CouponRedemptionStatus>()
      .notNull()
      .default('RESERVED'),
    /** The coupon as it was, so later edits do not rewrite history. */
    couponCodeSnapshot: text('coupon_code_snapshot').notNull(),
    discountTypeSnapshot: text('discount_type_snapshot')
      .$type<CouponDiscountType>()
      .notNull(),
    /** Off the items. */
    discountAmount: money('discount_amount').notNull().default('0'),
    /** Off the delivery charge. */
    shippingDiscountAmount: money('shipping_discount_amount')
      .notNull()
      .default('0'),
    currency: currency(),
    reservedAt: tstz('reserved_at').notNull().defaultNow(),
    redeemedAt: tstz('redeemed_at'),
    /** When an unfinished reservation lapses; null while an order holds it. */
    expiresAt: tstz('expires_at'),
    ...timestamps,
  },
  (t) => [
    unique('coupon_redemptions_coupon_order_uq').on(t.couponId, t.orderId),
    unique('coupon_redemptions_idempotency_uq').on(
      t.customerId,
      t.idempotencyKey,
    ),
    uniqueIndex('coupon_redemptions_active_order_uq')
      .on(t.orderId)
      .where(sql`${t.status} in ('RESERVED', 'REDEEMED')`),
    check(
      'coupon_redemptions_status_check',
      sql`${t.status} in ('RESERVED', 'REDEEMED', 'RELEASED', 'EXPIRED')`,
    ),
    check(
      'coupon_redemptions_type_check',
      sql`${t.discountTypeSnapshot} in ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_SHIPPING')`,
    ),
    check(
      'coupon_redemptions_amounts_check',
      sql`${t.discountAmount} >= 0 and ${t.shippingDiscountAmount} >= 0`,
    ),
    check(
      'coupon_redemptions_currency_check',
      sql`${t.currency} ~ '^[A-Z]{3}$'`,
    ),
    check(
      'coupon_redemptions_redeemed_check',
      sql`(${t.status} = 'REDEEMED') = (${t.redeemedAt} is not null)`,
    ),
    index('coupon_redemptions_coupon_idx').on(t.couponId, t.status),
    index('coupon_redemptions_coupon_customer_idx').on(
      t.couponId,
      t.customerId,
      t.status,
    ),
    index('coupon_redemptions_order_idx').on(t.orderId),
    index('coupon_redemptions_expiry_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'RESERVED'`),
  ],
);

/** What a redemption took off each line of its order, where it applies to lines. */
export const couponRedemptionItems = pgTable(
  'coupon_redemption_items',
  {
    id: id(),
    redemptionId: uuid('redemption_id')
      .notNull()
      .references(() => couponRedemptions.id, { onDelete: 'cascade' }),
    /** The line's index in the order's `items`. */
    lineNumber: integer('line_number').notNull(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'restrict' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => catalogProductVariants.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    /** The line before the discount. */
    lineSubtotal: money('line_subtotal').notNull(),
    discountAmount: money('discount_amount').notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('coupon_redemption_items_line_uq').on(t.redemptionId, t.lineNumber),
    check('coupon_redemption_items_line_check', sql`${t.lineNumber} >= 0`),
    check('coupon_redemption_items_quantity_check', sql`${t.quantity} > 0`),
    check(
      'coupon_redemption_items_amounts_check',
      sql`${t.lineSubtotal} >= 0 and ${t.discountAmount} >= 0 and ${t.discountAmount} <= ${t.lineSubtotal}`,
    ),
    index('coupon_redemption_items_product_idx').on(t.productId),
    index('coupon_redemption_items_variant_idx').on(t.variantId),
  ],
);
