import type {
  AddressSettings,
  AppLandingSettings,
  StorefrontSettings,
} from '../setting-groups.js';
import type { StoreSettings } from '../store-settings.js';

/** Id of the one row holding the store settings. */
export const STORE_SETTINGS_ID = 'store';

/** Every stored setting, of every group. */
export type SettingValues = StoreSettings &
  StorefrontSettings &
  AppLandingSettings &
  AddressSettings;

/**
 * Every settings group, stored as one JSONB object in the one `settings`
 * row. There are no column defaults: each group's defaults fill in whatever
 * was never saved.
 */
export type StoreSettingsRecord = Partial<SettingValues>;
