import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** A city or area within a district. Customers refer to it by `cityId`. */
@Schema({ collection: 'cities', timestamps: true })
export class City {
  @Prop({ type: Number, required: true, unique: true })
  cityId: number;

  @Prop({ type: Number, required: true })
  districtId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** Unpublished cities are hidden from customers and cannot be chosen. */
  @Prop({ type: Boolean, default: true })
  published: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

export type CityDocument = HydratedDocument<City>;
export const CitySchema = SchemaFactory.createForClass(City);

// The cities of one district, in display order.
CitySchema.index({ districtId: 1, displayOrder: 1, name: 1 });
