import { STORE_CURRENCY } from '../../shared/constants/store.constants.js';
import {
  APP_LANDING_SETTINGS,
  type AppLandingSettings,
  STOREFRONT_SETTINGS,
  type StorefrontSettings,
} from '../settings/setting-groups.js';
import type { AppLandingSettingsDto } from './dto/app-landing-settings.dto.js';

/**
 * The landing settings the app reads on launch, from the storefront and app
 * landing settings. Property names (including `AndriodForceUpdate`) are the
 * client contract. Returns a new object every time.
 */
export function toAppLandingSettings(
  storefront: StorefrontSettings,
  appLanding: AppLandingSettings,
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
    TotalShoppingCartProducts: 0,
    TotalWishListProducts: 0,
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
          Id: 0,
          CustomProperties: {},
        },
      ],
      CurrentLanguageId: 2,
      UseImages: false,
      CustomProperties: {},
    },
    CountryCode: '',
  };
}

/** The landing settings while no setting was ever saved. Read-only. */
export const DEFAULT_APP_LANDING_SETTINGS: Readonly<AppLandingSettingsDto> =
  Object.freeze(
    toAppLandingSettings(
      STOREFRONT_SETTINGS.defaults,
      APP_LANDING_SETTINGS.defaults,
    ),
  );
