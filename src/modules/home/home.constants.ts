import { STORE_CURRENCY } from '../../shared/constants/store.constants.js';
import {
  APP_LANDING_SETTINGS,
  type AppLandingSettings,
  STOREFRONT_SETTINGS,
  type StorefrontSettings,
} from '../settings/setting-groups.js';
import type { AppLandingSettingsDto } from './dto/app-landing-settings.dto.js';

/** The only language the store offers; the available list and the current one share it. */
const STORE_LANGUAGE_ID = 2;

/** How many items the caller has in each list. */
export interface ListCounts {
  shoppingCart: number;
  wishlist: number;
}

const EMPTY_LISTS: Readonly<ListCounts> = { shoppingCart: 0, wishlist: 0 };

/**
 * The landing settings the app reads on launch, from the storefront and app
 * landing settings and the caller's list counts. Property names (including `AndriodForceUpdate`) are the
 * client contract. Returns a new object every time.
 */
export function toAppLandingSettings(
  storefront: StorefrontSettings,
  appLanding: AppLandingSettings,
  counts: Readonly<ListCounts> = EMPTY_LISTS,
): AppLandingSettingsDto {
  return {
    ShowHomepageSlider: appLanding.showHomepageSlider,
    ShowFeaturedProducts: appLanding.showFeaturedProducts,
    SliderAutoPlay: appLanding.sliderAutoPlay,
    SliderAutoPlayTimeout: appLanding.sliderAutoPlayTimeout,
    ShowBestsellersOnHomepage: appLanding.showBestsellersOnHomepage,
    ShowHomepageCategoryProducts: appLanding.showHomepageCategoryProducts,
    ShowManufacturers: appLanding.showManufacturers,
    Rtl: false,
    AndroidVersion: appLanding.androidVersion,
    AndriodForceUpdate: appLanding.androidForceUpdate,
    PlayStoreUrl: appLanding.playStoreUrl,
    IOSVersion: appLanding.iosVersion,
    IOSForceUpdate: appLanding.iosForceUpdate,
    AppStoreUrl: appLanding.appStoreUrl,
    LogoUrl: appLanding.logoUrl,
    TotalShoppingCartProducts: counts.shoppingCart,
    TotalWishListProducts: counts.wishlist,
    AllowCustomersToUploadAvatars: false,
    AvatarMaximumSizeBytes: 20000,
    StoreClosed: storefront.storeClosed,
    // There is no route for customers to delete their account.
    AllowCustomersToDeleteAccount: false,
    WishlistEnabled: storefront.wishlistEnabled,
    ShoppingCartEnabled: storefront.shoppingCartEnabled,
    CurrencyNavSelector: {
      AvailableCurrencies: [
        {
          Name: STORE_CURRENCY.Name,
          CurrencySymbol: STORE_CURRENCY.Symbol,
          Id: STORE_CURRENCY.Id,
          CustomProperties: {},
        },
      ],
      CurrentCurrencyId: STORE_CURRENCY.Id,
      CustomProperties: {},
    },
    LanguageNavSelector: {
      AvailableLanguages: [
        {
          Name: 'English',
          FlagImageFileName: 'en.png',
          Id: STORE_LANGUAGE_ID,
          CustomProperties: {},
        },
      ],
      CurrentLanguageId: STORE_LANGUAGE_ID,
      UseImages: false,
      CustomProperties: {},
    },
    CountryCode: appLanding.countryCode,
  };
}

/**
 * The landing settings while no setting was ever saved and both
 * lists are empty. Read-only. */
export const DEFAULT_APP_LANDING_SETTINGS: Readonly<AppLandingSettingsDto> =
  Object.freeze(
    toAppLandingSettings(
      STOREFRONT_SETTINGS.defaults,
      APP_LANDING_SETTINGS.defaults,
    ),
  );
