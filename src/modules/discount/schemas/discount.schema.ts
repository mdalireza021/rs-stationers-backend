import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { DiscountLimitation, DiscountType } from '../discount-type.js';

/**
 * A discount, as nopCommerce's: what it reduces, by how much, when, for
 * whom, how often, and whether it needs a coupon code.
 */
@Schema({ collection: 'discounts', timestamps: true })
export class Discount {
  @Prop({ type: Number, required: true, unique: true })
  discountId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, enum: Object.values(DiscountType), required: true })
  discountType: DiscountType;

  /** A percentage of the amount (`discountPercentage`), else a fixed `discountAmount`. */
  @Prop({ type: Boolean, default: false })
  usePercentage: boolean;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  discountPercentage: number;

  /** In Taka. */
  @Prop({ type: Number, default: 0, min: 0 })
  discountAmount: number;

  /** The most a percentage discount takes off, in Taka; null for no cap. */
  @Prop({ type: Number, default: null })
  maximumDiscountAmount: number | null;

  /** Null: from the start. */
  @Prop({ type: Date, default: null })
  startDate: Date | null;

  /** Null: without end. */
  @Prop({ type: Date, default: null })
  endDate: Date | null;

  @Prop({ type: Boolean, default: false })
  requiresCouponCode: boolean;

  /** Upper case; only with `requiresCouponCode`, and unique. */
  @Prop({ type: String, default: null })
  couponCode: string | null;

  @Prop({
    type: String,
    enum: Object.values(DiscountLimitation),
    default: DiscountLimitation.Unlimited,
  })
  discountLimitation: DiscountLimitation;

  /** The N of a limited discount. */
  @Prop({ type: Number, default: 1, min: 1 })
  limitationTimes: number;

  /**
   * Orders that used a limited discount and were not cancelled. Raised in
   * the order's transaction, which also makes concurrent uses take turns.
   */
  @Prop({ type: Number, default: 0, min: 0 })
  usageCount: number;

  /** Cumulative discounts add up; otherwise the best one applies. */
  @Prop({ type: Boolean, default: false })
  isCumulative: boolean;

  /** Targets of `AssignedToSkus`. */
  @Prop({ type: [Number], default: [] })
  productIds: number[];

  /** Targets of `AssignedToCategories`: products in these categories themselves. */
  @Prop({ type: [Number], default: [] })
  categoryIds: number[];

  /** Targets of `AssignedToManufacturers`. */
  @Prop({ type: [Number], default: [] })
  manufacturerIds: number[];

  /**
   * Requirement: the cart's subtotal (after product discounts) must reach
   * this; null for none. Not for product discounts.
   */
  @Prop({ type: Number, default: null })
  minimumSubTotal: number | null;

  /** Requirement: the customer has one of these roles; empty for anyone. */
  @Prop({ type: [String], default: [] })
  customerRoles: string[];

  @Prop({ type: Boolean, default: true })
  active: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type DiscountDocument = HydratedDocument<Discount>;
export const DiscountSchema = SchemaFactory.createForClass(Discount);

// Coupon codes are unique; discounts without one have none.
DiscountSchema.index(
  { couponCode: 1 },
  {
    unique: true,
    partialFilterExpression: { couponCode: { $type: 'string' } },
  },
);
// The current discounts, read for every cart and product page.
DiscountSchema.index({ active: 1, discountType: 1 });
