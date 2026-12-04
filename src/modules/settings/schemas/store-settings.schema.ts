import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { StoreSettings } from '../store-settings.js';

/** `_id` of the one document holding the store settings. */
export const STORE_SETTINGS_ID = 'store';

/**
 * The store settings, stored as a single document in `settings`. Fields have
 * no schema defaults: `withDefaults()` fills in whatever was never saved.
 */
@Schema({ collection: 'settings', timestamps: true, versionKey: false })
export class StoreSettingsRecord implements Partial<StoreSettings> {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: Number, min: 0 })
  orderMinimumSubtotal?: number;

  @Prop({ type: Number, min: 0 })
  freeShippingOverAmount?: number | null;

  @Prop({ type: Boolean })
  anonymousCheckoutAllowed?: boolean;

  @Prop({ type: Number, min: 0 })
  codAdditionalFee?: number;
}

export const StoreSettingsRecordSchema =
  SchemaFactory.createForClass(StoreSettingsRecord);
