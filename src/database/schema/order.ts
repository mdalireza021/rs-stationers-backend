import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  OrderStatus,
  ShippingStatus,
} from '../../modules/order/order-status.js';
import type { PaymentStatus } from '../../modules/payment/payment-status.js';
import type {
  OrderAddress,
  OrderCoupon,
  OrderDiscount,
  OrderItem,
  OrderNote,
} from '../../modules/order/schemas/order.schema.js';
import { timestamps, tstz } from './common.js';

const money = (name: string) =>
  numeric(name, { precision: 12, scale: 2, mode: 'number' });

/**
 * Orders are snapshots: addresses, lines, discounts and notes are stored with
 * the order as JSONB and are never queried into individually.
 */
export const orders = pgTable(
  'orders',
  {
    orderId: integer('order_id').primaryKey(),
    customOrderNumber: text('custom_order_number').notNull(),
    customerId: integer('customer_id'),
    customerEmail: text('customer_email'),
    ownerKey: text('owner_key').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash'),
    orderStatus: text('order_status').$type<OrderStatus>().notNull(),
    paymentStatus: text('payment_status').$type<PaymentStatus>().notNull(),
    shippingStatus: text('shipping_status').$type<ShippingStatus>().notNull(),
    paymentMethodSystemName: text('payment_method_system_name').notNull(),
    paymentMethodName: text('payment_method_name').notNull(),
    shippingMethodId: integer('shipping_method_id').notNull(),
    shippingMethodName: text('shipping_method_name').notNull(),
    /** The method's price version and charge when the order was placed. */
    shippingPriceVersion: integer('shipping_price_version'),
    shippingBaseCharge: money('shipping_base_charge'),
    shippingAddress: jsonb('shipping_address').$type<OrderAddress>().notNull(),
    billingAddress: jsonb('billing_address').$type<OrderAddress>().notNull(),
    items: jsonb('items').$type<OrderItem[]>().notNull().default([]),
    orderSubtotal: money('order_subtotal').notNull(),
    orderSubTotalDiscount: money('order_sub_total_discount')
      .notNull()
      .default(0),
    orderShipping: money('order_shipping').notNull(),
    paymentMethodAdditionalFee: money(
      'payment_method_additional_fee',
    ).notNull(),
    orderDiscount: money('order_discount').notNull(),
    orderTotal: money('order_total').notNull(),
    discounts: jsonb('discounts')
      .$type<OrderDiscount[]>()
      .notNull()
      .default([]),
    customerNote: text('customer_note'),
    /** The coupon used, copied; null without one. */
    coupon: jsonb('coupon').$type<OrderCoupon>(),
    notes: jsonb('notes').$type<OrderNote[]>().notNull().default([]),
    confirmedAt: tstz('confirmed_at'),
    processingAt: tstz('processing_at'),
    paidAt: tstz('paid_at'),
    shippedAt: tstz('shipped_at'),
    deliveredAt: tstz('delivered_at'),
    cancelledAt: tstz('cancelled_at'),
    returnedAt: tstz('returned_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('orders_custom_order_number_uq').on(t.customOrderNumber),
    uniqueIndex('orders_owner_idempotency_uq').on(t.ownerKey, t.idempotencyKey),
    index('orders_customer_created_idx').on(
      t.customerId,
      t.createdAt.desc().nullsFirst(),
      t.orderId.desc().nullsFirst(),
    ),
    index('orders_created_idx').on(
      t.createdAt.desc().nullsFirst(),
      t.orderId.desc().nullsFirst(),
    ),
    index('orders_status_created_idx').on(
      t.orderStatus,
      t.createdAt.desc().nullsFirst(),
      t.orderId.desc().nullsFirst(),
    ),
  ],
);
