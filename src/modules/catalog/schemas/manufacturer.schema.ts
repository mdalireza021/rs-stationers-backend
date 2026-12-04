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
  @Prop({ type: String, required: true, trim: true, lowercase: true })
  seName: string;

  @Prop({ type: String, default: null, trim: true })
  pictureUrl: string | null;

  @Prop({ type: Boolean, default: true })
  published: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

export type ManufacturerDocument = HydratedDocument<Manufacturer>;
export const ManufacturerSchema = SchemaFactory.createForClass(Manufacturer);
