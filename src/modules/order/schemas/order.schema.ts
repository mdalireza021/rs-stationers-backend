import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { DiscountType } from '../../discount/discount-type.js';
import { PaymentStatus } from '../../payment/payment-status.js';
import { OrderStatus, ShippingStatus } from '../order-status.js';
import {
  ADDRESS_TYPES,
  AddressType,
} from '../../directory/address.constants.js';

/**
 * An address as it was when the order was placed, with the names of its
 * district and city: later changes to the address book or the directory
 * never change an order.
 */
@Schema({ _id: false })
export class OrderAddress {
  @Prop({ type: Number, enum: ADDRESS_TYPES })
  addressType?: AddressType;

  @Prop({ type: String })
  fullName?: string;

  /** Legacy, only on orders placed before `fullName`; see `addressText`. */
  @Prop({ type: String })
  firstName?: string;

  /** Legacy, as `firstName`. */
  @Prop({ type: String })
  lastName?: string;

  @Prop({ type: String, default: null })
  email: string | null;

  @Prop({ type: String, default: null })
  phone: string | null;

  @Prop({ type: Number, required: true })
  districtId: number;

  @Prop({ type: String, default: null })
  districtName: string | null;

  @Prop({ type: Number, default: null })
  cityId: number | null;

  @Prop({ type: String, default: null })
  cityName: string | null;

  /** Legacy typed area, as `firstName`. */
  @Prop({ type: String })
  area?: string | null;

  @Prop({ type: String, default: null })
  streetAddress: string | null;

  @Prop({ type: String, default: null })
  zipPostalCode: string | null;
}

@Schema({ _id: false })
export class OrderItemAttribute {
  @Prop({ type: Number, required: true })
  attributeId: number;

  @Prop({ type: [Number], default: [] })
  valueIds: number[];
}

/** A product as it was bought: name, SKU, values and price are copies. */
@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: Number, required: true })
  productId: number;

  @Prop({ type: String, required: true })
  productName: string;

  @Prop({ type: String, required: true })
  productSeName: string;

  @Prop({ type: String, default: null })
  sku: string | null;

  @Prop({
    type: [SchemaFactory.createForClass(OrderItemAttribute)],
    default: [],
  })
  attributes: OrderItemAttribute[];

  /** The selected values for display, e.g. `Size: L; Color: Red`. */
  @Prop({ type: String, default: '' })
  attributeInfo: string;

  /**
   * The combination the stock was taken from (its `attributesKey`), or null
   * for the product's own stock. Cancelling puts the stock back there.
   */
  @Prop({ type: String, default: null })
  stockKey: string | null;

  @Prop({ type: String, default: null })
  pictureUrl: string | null;

  @Prop({ type: Number, required: true, min: 1 })
  quantity: number;

  /** After product discounts. */
  @Prop({ type: Number, required: true, min: 0 })
  unitPrice: number;

  /** `unitPrice` × `quantity`. */
  @Prop({ type: Number, required: true, min: 0 })
  subTotal: number;

  /**
   * What product discounts took off the line, in Taka. Missing on orders
   * placed before discounts, which had none.
   */
  @Prop({ type: Number, default: 0, min: 0 })
  discount?: number;
}

/**
 * A discount the order got, as it was when the order was placed, and what it
 * took off in all (from the products, the subtotal, shipping or the total).
 */
@Schema({ _id: false })
export class OrderDiscount {
  @Prop({ type: Number, required: true })
  discountId: number;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, enum: Object.values(DiscountType), required: true })
  discountType: DiscountType;

  /** The coupon code it needed, or null. */
  @Prop({ type: String, default: null })
  couponCode: string | null;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;
}

/** A line in the order's history, as nopCommerce's order notes. */
@Schema({ _id: false })
export class OrderNote {
  @Prop({ type: String, required: true })
  note: string;

  /** Shown on the customer's order page; otherwise only administrators see it. */
  @Prop({ type: Boolean, default: false })
  displayToCustomer: boolean;

  @Prop({ type: Date, required: true })
  createdAt: Date;
}

/**
 * A placed order. Everything about the purchase is copied in when it is
 * placed (items, prices, addresses, shipping and payment method), so the
 * order reads the same whatever happens to the catalog later.
 *
 * `autoIndex` is on even in production: the unique idempotency index is what
 * stops a retried checkout from placing the order twice.
 */
@Schema({ collection: 'orders', timestamps: true, autoIndex: true })
export class Order {
  @Prop({ type: Number, required: true, unique: true })
  orderId: number;

  /** The number customers see, e.g. `RS-000123`. */
  @Prop({ type: String, required: true, unique: true })
  customOrderNumber: string;

  /** Null for a guest's order. */
  @Prop({ type: Number, default: null })
  customerId: number | null;

  @Prop({ type: String, default: null })
  customerEmail: string | null;

  /** Whose cart it came from: `customer:<customerId>` or `guest:<deviceId>`. */
  @Prop({ type: String, required: true })
  ownerKey: string;

  /** The checkout's `Idempotency-Key`, unique per owner. */
  @Prop({ type: String, required: true })
  idempotencyKey: string;

  /**
   * SHA-256 of the confirmation's body, so the key cannot be reused for
   * another order. Null on orders placed before it was stored.
   */
  @Prop({ type: String, default: null })
  requestHash?: string | null;

  @Prop({ type: String, enum: Object.values(OrderStatus), required: true })
  orderStatus: OrderStatus;

  @Prop({ type: String, enum: Object.values(PaymentStatus), required: true })
  paymentStatus: PaymentStatus;

  @Prop({ type: String, enum: Object.values(ShippingStatus), required: true })
  shippingStatus: ShippingStatus;

  @Prop({ type: String, required: true })
  paymentMethodSystemName: string;

  @Prop({ type: String, required: true })
  paymentMethodName: string;

  @Prop({ type: Number, required: true })
  shippingMethodId: number;

  @Prop({ type: String, required: true })
  shippingMethodName: string;

  @Prop({ type: SchemaFactory.createForClass(OrderAddress), required: true })
  shippingAddress: OrderAddress;

  @Prop({ type: SchemaFactory.createForClass(OrderAddress), required: true })
  billingAddress: OrderAddress;

  @Prop({ type: [SchemaFactory.createForClass(OrderItem)], default: [] })
  items: OrderItem[];

  /** The sum of the items' subtotals (after product discounts), in Taka. */
  @Prop({ type: Number, required: true, min: 0 })
  orderSubtotal: number;

  /**
   * Taken off the subtotal by subtotal discounts. Missing on orders placed
   * before discounts.
   */
  @Prop({ type: Number, default: 0, min: 0 })
  orderSubTotalDiscount?: number;

  /** After shipping discounts. */
  @Prop({ type: Number, required: true, min: 0 })
  orderShipping: number;

  @Prop({ type: Number, required: true, min: 0 })
  paymentMethodAdditionalFee: number;

  /** Taken off the order total by order total discounts. */
  @Prop({ type: Number, required: true, min: 0 })
  orderDiscount: number;

  /**
   * What the customer pays: subtotal − subtotal discount + shipping + fee −
   * discount.
   */
  @Prop({ type: Number, required: true, min: 0 })
  orderTotal: number;

  /**
   * Every discount the order got. Cancelling the order gives their uses
   * back. Missing on orders placed before discounts.
   */
  @Prop({ type: [SchemaFactory.createForClass(OrderDiscount)], default: [] })
  discounts?: OrderDiscount[];

  @Prop({ type: String, default: null })
  customerNote: string | null;

  @Prop({ type: [SchemaFactory.createForClass(OrderNote)], default: [] })
  notes: OrderNote[];

  /** Missing on orders placed before the confirm step, as `processingAt`. */
  @Prop({ type: Date, default: null })
  confirmedAt?: Date | null;

  @Prop({ type: Date, default: null })
  processingAt?: Date | null;

  @Prop({ type: Date, default: null })
  paidAt: Date | null;

  @Prop({ type: Date, default: null })
  shippedAt: Date | null;

  @Prop({ type: Date, default: null })
  deliveredAt: Date | null;

  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  /** When a refused parcel came back; the order is then cancelled too. */
  @Prop({ type: Date, default: null })
  returnedAt?: Date | null;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type OrderDocument = HydratedDocument<Order>;
export const OrderSchema = SchemaFactory.createForClass(Order);

// A retried checkout finds the order its first attempt placed.
OrderSchema.index({ ownerKey: 1, idempotencyKey: 1 }, { unique: true });
// Order lists sort newest first, then by id (`NEWEST_FIRST`): these give
// that order without sorting in memory. A customer's order history:
OrderSchema.index({ customerId: 1, createdAt: -1, orderId: -1 });
// The admin order list, all orders or by status:
OrderSchema.index({ createdAt: -1, orderId: -1 });
OrderSchema.index({ orderStatus: 1, createdAt: -1, orderId: -1 });

/** Indexes the ones above replaced; `db:indexes` drops them. */
export const REPLACED_ORDER_INDEXES: readonly string[] = [
  'customerId_1_createdAt_-1',
  'createdAt_-1',
  'orderStatus_1_createdAt_-1',
];
