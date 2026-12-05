import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * One order's use of a discount, as nopCommerce's discount usage history.
 * Written with the order, in its transaction; removed when the order is
 * cancelled, which gives the use back.
 */
@Schema({ collection: 'discount_usage_history' })
export class DiscountUsage {
  @Prop({ type: Number, required: true })
  discountId: number;

  @Prop({ type: Number, required: true })
  orderId: number;

  @Prop({ type: String, required: true })
  customOrderNumber: string;

  /** Null for a guest's order. */
  @Prop({ type: Number, default: null })
  customerId: number | null;

  /** What the discount took off the order, in Taka. */
  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  /**
   * Whether placing the order took one from the discount's `usageCount`
   * (a limited discount); only such a use is given back. Unset on uses saved
   * before this field: they are given back if the discount is limited now.
   */
  @Prop({ type: Boolean })
  counted?: boolean;

  @Prop({ type: Date, required: true })
  createdAt: Date;
}

export type DiscountUsageDocument = HydratedDocument<DiscountUsage>;
export const DiscountUsageSchema = SchemaFactory.createForClass(DiscountUsage);

DiscountUsageSchema.index({ discountId: 1, orderId: 1 }, { unique: true });
// A customer's uses of a per-customer discount.
DiscountUsageSchema.index({ discountId: 1, customerId: 1 });
// The uses to give back when an order is cancelled.
DiscountUsageSchema.index({ orderId: 1 });
// The admin list of a discount's uses, newest first.
DiscountUsageSchema.index({ discountId: 1, createdAt: -1 });
