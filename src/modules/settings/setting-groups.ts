/**
 * Settings are stored as top-level keys of the one settings document and
 * edited in groups, as nopCommerce's settings pages. Keys must be unique
 * across groups: saving a group sets only its own keys, so groups never
 * overwrite each other.
 */
export interface SettingGroup<T extends object> {
  /** Values used for any setting that was never saved. */
  readonly defaults: Readonly<T>;
  readonly keys: readonly (keyof T & string)[];
}

/** A group whose settings are the keys of `defaults`. */
export function settingGroup<T extends object>(defaults: T): SettingGroup<T> {
  const frozen = Object.freeze({ ...defaults });
  return Object.freeze({
    defaults: frozen,
    keys: Object.freeze(Object.keys(frozen)) as readonly (keyof T & string)[],
  });
}

/**
 * The group's stored values with defaults for any that are missing, e.g.
 * settings added after the document was last saved. Ignores anything else
 * stored. Never returns the shared defaults object.
 */
export function readGroup<T extends object>(
  group: SettingGroup<T>,
  stored: object | null,
): T {
  const values = { ...group.defaults } as T;
  if (!stored) return values;
  const record = stored as Record<string, unknown>;
  for (const key of group.keys) {
    if (record[key] !== undefined) {
      (values as Record<string, unknown>)[key] = record[key];
    }
  }
  return values;
}

/** Only the group's settings, in a fixed order, whatever object was passed. */
export function pickGroup<T extends object>(
  group: SettingGroup<T>,
  values: T,
): T {
  return Object.fromEntries(
    group.keys.map((key) => [key, values[key]]),
  ) as unknown as T;
}

/**
 * What the storefront offers. Read by the product page, the cart, the
 * wishlist, checkout and the app's landing settings.
 */
export interface StorefrontSettings {
  /** Whether customers can use the shopping cart; off disables buying. */
  shoppingCartEnabled: boolean;
  /** Whether customers can add products to their wishlist. */
  wishlistEnabled: boolean;
  /** The short return policy shown on every product page; null hides it. */
  returnPolicy: string | null;
  /** While true, checkout is refused; browsing and the cart still work. */
  storeClosed: boolean;
}

export const STOREFRONT_SETTINGS = settingGroup<StorefrontSettings>({
  shoppingCartEnabled: true,
  wishlistEnabled: true,
  returnPolicy: '7-day easy return',
  storeClosed: false,
});

/** What the mobile app shows on launch and on its home page. */
export interface AppLandingSettings {
  showHomepageSlider: boolean;
  sliderAutoPlay: boolean;
  /** Seconds between slides. */
  sliderAutoPlayTimeout: number;
  showFeaturedProducts: boolean;
  showBestsellersOnHomepage: boolean;
  showHomepageCategoryProducts: boolean;
  showManufacturers: boolean;
  /** Latest Android app version, e.g. `5.0.0`. */
  androidVersion: string;
  /** Whether older Android apps must update before they can be used. */
  androidForceUpdate: boolean;
  /** Empty when there is none. */
  playStoreUrl: string;
  /** Latest iOS app version, e.g. `1.0.0`. */
  iosVersion: string;
  /** Whether older iOS apps must update before they can be used. */
  iosForceUpdate: boolean;
  /** Empty when there is none. */
  appStoreUrl: string;
  /** Empty when the app uses its built-in logo. */
  logoUrl: string;
  /** A dial code like `+880` or a country like `BD`; empty for none. */
  countryCode: string;
}

export const APP_LANDING_SETTINGS = settingGroup<AppLandingSettings>({
  showHomepageSlider: true,
  sliderAutoPlay: true,
  sliderAutoPlayTimeout: 5,
  showFeaturedProducts: true,
  showBestsellersOnHomepage: false,
  showHomepageCategoryProducts: true,
  showManufacturers: true,
  androidVersion: '5.0.0',
  androidForceUpdate: false,
  playStoreUrl: '',
  iosVersion: '1.0.0',
  iosForceUpdate: true,
  appStoreUrl: '',
  logoUrl: '',
  countryCode: '',
});

/** Which address fields the store shows and requires, and how many are kept. */
export interface AddressSettings {
  addressEmailEnabled: boolean;
  addressEmailRequired: boolean;
  addressPhoneEnabled: boolean;
  addressPhoneRequired: boolean;
  /** Whether address forms show the country. */
  addressCountryEnabled: boolean;
  addressZipEnabled: boolean;
  addressZipRequired: boolean;
  addressStreetRequired: boolean;
  /** Most addresses a customer can keep. */
  addressMaxPerCustomer: number;
}

export const ADDRESS_SETTINGS = settingGroup<AddressSettings>({
  addressEmailEnabled: true,
  addressEmailRequired: false,
  addressPhoneEnabled: true,
  addressPhoneRequired: true,
  addressCountryEnabled: true,
  addressZipEnabled: true,
  addressZipRequired: false,
  addressStreetRequired: true,
  addressMaxPerCustomer: 10,
});

export const MAX_ADDRESSES_PER_CUSTOMER_LIMIT = 50;

/** Whether the store sends push notifications at all. */
export interface PushSettings {
  /** Off, no push is sent: not order updates, not campaigns. */
  pushEnabled: boolean;
}

export const PUSH_SETTINGS = settingGroup<PushSettings>({
  pushEnabled: false,
});
