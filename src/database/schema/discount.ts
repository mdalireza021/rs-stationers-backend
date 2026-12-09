import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  DiscountLimitation,
  DiscountType,
} from '../../modules/discount/discount-type.js';
import { timestamps, tstz } from './common.js';

const money = (name: string) =>
  numeric(name, { precision: 12, scale: 2, mode: 'number' });

export const discounts = pgTable(
  'discounts',
  {
    discountId: integer('discount_id').primaryKey(),
    name: text('name').notNull(),
    discountType: text('discount_type').$type<DiscountType>().notNull(),
    usePercentage: boolean('use_percentage').notNull().default(false),
    discountPercentage: numeric('discount_percentage', {
      precision: 5,
      scale: 2,
      mode: 'number',
    })
      .notNull()
      .default(0),
    discountAmount: money('discount_amount').notNull().default(0),
    maximumDiscountAmount: money('maximum_discount_amount'),
    startDate: tstz('start_date'),
    endDate: tstz('end_date'),
    requiresCouponCode: boolean('requires_coupon_code')
      .notNull()
      .default(false),
    couponCode: text('coupon_code'),
    discountLimitation: text('discount_limitation')
      .$type<DiscountLimitation>()
      .notNull()
      .default('Unlimited' as DiscountLimitation),
    limitationTimes: integer('limitation_times').notNull().default(1),
    usageCount: integer('usage_count').notNull().default(0),
    isCumulative: boolean('is_cumulative').notNull().default(false),
    productIds: integer('product_ids').array().notNull().default([]),
    categoryIds: integer('category_ids').array().notNull().default([]),
    manufacturerIds: integer('manufacturer_ids').array().notNull().default([]),
    minimumSubTotal: money('minimum_sub_total'),
    customerRoles: text('customer_roles').array().notNull().default([]),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('discounts_coupon_code_uq')
      .on(t.couponCode)
      .where(sql`${t.couponCode} is not null`),
    index('discounts_active_type_idx').on(t.active, t.discountType),
  ],
);

export const discountUsageHistory = pgTable(
  'discount_usage_history',
  {
    id: serial('id').primaryKey(),
    discountId: integer('discount_id').notNull(),
    orderId: integer('order_id').notNull(),
    customOrderNumber: text('custom_order_number').notNull(),
    customerId: integer('customer_id'),
    amount: money('amount').notNull(),
    counted: boolean('counted'),
    createdAt: tstz('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('discount_usage_discount_order_uq').on(t.discountId, t.orderId),
    index('discount_usage_discount_customer_idx').on(
      t.discountId,
      t.customerId,
    ),
    index('discount_usage_order_idx').on(t.orderId),
    index('discount_usage_discount_created_idx').on(
      t.discountId,
      t.createdAt.desc().nullsFirst(),
    ),
  ],
);
