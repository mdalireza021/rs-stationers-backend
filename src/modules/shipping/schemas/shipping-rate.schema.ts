import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * What a shipping method costs for a place: a city (district and city), a
 * whole district (city null), or anywhere else (both null, the method's
 * default). The most specific rate for the address applies; without one,
 * the method does not deliver there.
 */
@Schema({ collection: 'shipping_rates', timestamps: true })
export class ShippingRate {
  @Prop({ type: Number, required: true, unique: true })
  shippingRateId: number;

  @Prop({ type: Number, required: true })
  shippingMethodId: number;

  @Prop({ type: Number, default: null })
  districtId: number | null;

  /** Only with a district: the city must belong to it. */
  @Prop({ type: Number, default: null })
  cityId: number | null;

  /** In Taka. */
  @Prop({ type: Number, required: true, min: 0 })
  rate: number;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type ShippingRateDocument = HydratedDocument<ShippingRate>;
export const ShippingRateSchema = SchemaFactory.createForClass(ShippingRate);

// One rate per method and place; also finds a method's rates for an address.
ShippingRateSchema.index(
  { shippingMethodId: 1, districtId: 1, cityId: 1 },
  { unique: true },
);
