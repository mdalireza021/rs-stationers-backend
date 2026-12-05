import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * A district of Bangladesh, the top level of an address (nopCommerce's
 * state/province). Customers and addresses refer to it by `districtId`.
 */
@Schema({ collection: 'districts', timestamps: true })
export class District {
  @Prop({ type: Number, required: true, unique: true })
  districtId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** Unpublished districts are hidden from customers and cannot be chosen. */
  @Prop({ type: Boolean, default: true })
  published: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

export type DistrictDocument = HydratedDocument<District>;
export const DistrictSchema = SchemaFactory.createForClass(District);

/** Names compare without case, as administrators type them. */
export const NAME_COLLATION = { locale: 'en', strength: 2 } as const;

// No two districts share a name.
DistrictSchema.index(
  { name: 1 },
  { unique: true, collation: NAME_COLLATION, name: 'name_unique' },
);
