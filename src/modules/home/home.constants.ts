import type { AppLandingSettingsDto } from './dto/app-landing-settings.dto.js';

/**
 * Settings returned until they are stored in MongoDB. Treat as read-only:
 * `HomeService` hands out copies.
 */
export const DEFAULT_APP_LANDING_SETTINGS: Readonly<AppLandingSettingsDto> =
  Object.freeze({
    ShowHomepageSlider: true,
    ShowFeaturedProducts: true,
    SliderAutoPlay: true,
    SliderAutoPlayTimeout: 5,
    ShowBestsellersOnHomepage: false,
    ShowHomepageCategoryProducts: true,
    ShowManufacturers: true,
    Rtl: false,
    AndroidVersion: '5.0.0',
    AndriodForceUpdate: false,
    PlayStoreUrl: '',
    IOSVersion: '1.0.0',
    IOSForceUpdate: true,
    AppStoreUrl: '',
    LogoUrl: '',
    TotalShoppingCartProducts: 0,
    TotalWishListProducts: 0,
    AllowCustomersToUploadAvatars: false,
    AvatarMaximumSizeBytes: 20000,
    StoreClosed: false,
    AllowCustomersToDeleteAccount: false,
    WishlistEnabled: true,
    ShoppingCartEnabled: true,
    CurrencyNavSelector: {
      AvailableCurrencies: [
        { Name: 'Taka', CurrencySymbol: 'tk', Id: 6, CustomProperties: {} },
      ],
      CurrentCurrencyId: 6,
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
  });
