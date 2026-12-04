import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * A way of delivering orders, as nopCommerce's shipping methods, such as
 * standard or express delivery. What it costs depends on where it goes: see
 * `ShippingRate`.
 */
@Schema({ collection: 'shipping_methods', timestamps: true })
export class ShippingMethod {
  @Prop({ type: Number, required: true, unique: true })
  shippingMethodId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** Shown with the option, e.g. the expected delivery time. */
  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  /** Inactive methods are not offered to customers. */
  @Prop({ type: Boolean, default: true })
  active: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type ShippingMethodDocument = HydratedDocument<ShippingMethod>;
export const ShippingMethodSchema =
  SchemaFactory.createForClass(ShippingMethod);
