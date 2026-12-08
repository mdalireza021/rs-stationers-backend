import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type {
  AddressSettings,
  AppLandingSettings,
  StorefrontSettings,
} from '../setting-groups.js';
import type { StoreSettings } from '../store-settings.js';

/** `_id` of the one document holding the store settings. */
export const STORE_SETTINGS_ID = 'store';

/** Every stored setting, of every group. */
export type SettingValues = StoreSettings &
  StorefrontSettings &
  AppLandingSettings &
  AddressSettings;

/**
 * Every settings group, stored as a single document in `settings`. Fields
 * have no schema defaults: each group's defaults fill in whatever was never
 * saved.
 */
@Schema({ collection: 'settings', timestamps: true, versionKey: false })
export class StoreSettingsRecord implements Partial<SettingValues> {
  @Prop({ type: String })
  _id: string;

  // Store
  @Prop({ type: Number, min: 0 })
  orderMinimumSubtotal?: number;

  @Prop({ type: Number, min: 0 })
  freeShippingOverAmount?: number | null;

  @Prop({ type: Boolean })
  anonymousCheckoutAllowed?: boolean;

  @Prop({ type: Number, min: 0 })
  codAdditionalFee?: number;

  // Storefront
  @Prop({ type: Boolean })
  shoppingCartEnabled?: boolean;

  @Prop({ type: Boolean })
  wishlistEnabled?: boolean;

  @Prop({ type: String })
  returnPolicy?: string | null;

  @Prop({ type: Boolean })
  storeClosed?: boolean;

  // Address
  @Prop({ type: Boolean })
  addressEmailEnabled?: boolean;

  @Prop({ type: Boolean })
  addressEmailRequired?: boolean;

  @Prop({ type: Boolean })
  addressPhoneEnabled?: boolean;

  @Prop({ type: Boolean })
  addressPhoneRequired?: boolean;

  @Prop({ type: Boolean })
  addressCountryEnabled?: boolean;

  @Prop({ type: Boolean })
  addressZipEnabled?: boolean;

  @Prop({ type: Boolean })
  addressZipRequired?: boolean;

  @Prop({ type: Boolean })
  addressStreetRequired?: boolean;

  @Prop({ type: Number, min: 1 })
  addressMaxPerCustomer?: number;

  // App landing
  @Prop({ type: Boolean })
  showHomepageSlider?: boolean;

  @Prop({ type: Boolean })
  sliderAutoPlay?: boolean;

  @Prop({ type: Number, min: 1 })
  sliderAutoPlayTimeout?: number;

  @Prop({ type: Boolean })
  showFeaturedProducts?: boolean;

  @Prop({ type: Boolean })
  showBestsellersOnHomepage?: boolean;

  @Prop({ type: Boolean })
  showHomepageCategoryProducts?: boolean;

  @Prop({ type: Boolean })
  showManufacturers?: boolean;

  @Prop({ type: String })
  androidVersion?: string;

  @Prop({ type: Boolean })
  androidForceUpdate?: boolean;

  @Prop({ type: String })
  playStoreUrl?: string;

  @Prop({ type: String })
  iosVersion?: string;

  @Prop({ type: Boolean })
  iosForceUpdate?: boolean;

  @Prop({ type: String })
  appStoreUrl?: string;

  @Prop({ type: String })
  logoUrl?: string;

  @Prop({ type: String })
  countryCode?: string;
}

export const StoreSettingsRecordSchema =
  SchemaFactory.createForClass(StoreSettingsRecord);
