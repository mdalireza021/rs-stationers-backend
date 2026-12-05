import {
  type AppLandingSettings,
  readGroup,
  settingGroup,
  type StorefrontSettings,
} from './setting-groups.js';

/**
 * Store-wide settings an administrator can change without a release, as
 * nopCommerce's settings. Read on every request that needs them: there is no
 * in-memory cache, so a change applies at once on every serverless instance.
 */
export interface StoreSettings {
  /** Orders below this subtotal cannot be placed; 0 means no minimum. */
  orderMinimumSubtotal: number;
  /** Shipping is free from this order subtotal on; null turns it off. */
  freeShippingOverAmount: number | null;
  /** Whether guests may check out without registering. */
  anonymousCheckoutAllowed: boolean;
  /** Fee added to the order total when paying cash on delivery. */
  codAdditionalFee: number;
}

export const STORE_SETTINGS = settingGroup<StoreSettings>({
  orderMinimumSubtotal: 0,
  freeShippingOverAmount: null,
  anonymousCheckoutAllowed: false,
  codAdditionalFee: 0,
});

/** Values used for any setting that was never saved. */
export const DEFAULT_STORE_SETTINGS: Readonly<StoreSettings> =
  STORE_SETTINGS.defaults;

export const STORE_SETTING_KEYS = STORE_SETTINGS.keys;

/** Every settings group, read together from the one settings document. */
export interface AllSettings {
  store: StoreSettings;
  storefront: StorefrontSettings;
  appLanding: AppLandingSettings;
}

/**
 * The stored values with defaults for any that are missing, e.g. settings
 * added after the document was last saved. Ignores anything else stored.
 */
export function withDefaults(
  stored: Partial<Record<keyof StoreSettings, unknown>> | null,
): StoreSettings {
  return readGroup(STORE_SETTINGS, stored);
}
