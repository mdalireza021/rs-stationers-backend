import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** A brand. Products refer to it by `manufacturerId`. */
@Schema({ collection: 'manufacturers', timestamps: true })
export class Manufacturer {
  @Prop({ type: Number, required: true, unique: true })
  manufacturerId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** URL slug for the website, e.g. `bata`. */
  @Prop({
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  })
  seName: string;

  /** HTML shown on the brand's page. */
  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: String, default: null, trim: true })
  pictureUrl: string | null;

  @Prop({ type: Boolean, default: true })
  published: boolean;

  /** Soft delete: hidden from the store and the admin lists, but kept. */
  @Prop({ type: Boolean, default: false })
  deleted: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type ManufacturerDocument = HydratedDocument<Manufacturer>;
export const ManufacturerSchema = SchemaFactory.createForClass(Manufacturer);
