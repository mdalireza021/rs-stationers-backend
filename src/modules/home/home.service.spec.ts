import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Test } from '@nestjs/testing';
import { CatalogService } from '../catalog/catalog.service.js';
import {
  APP_LANDING_SETTINGS,
  STOREFRONT_SETTINGS,
} from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import { CartOwnerService } from '../shopping-cart/cart-owner.service.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { DEFAULT_APP_LANDING_SETTINGS } from './home.constants.js';
import { HomeService } from './home.service.js';

describe('HomeService', () => {
  let service: HomeService;
  const catalog = { featuredProducts: vi.fn() };
  const settings = { getSettings: vi.fn() };
  const cartOwners = { forRequest: vi.fn() };
  const carts = { countProducts: vi.fn() };
  const client = {
    deviceId: 'phone-1',
    userAgent: null,
    isMobileApp: true,
  };
  const owner = { deviceId: 'phone-1' };
  const landing = () => service.getAppLandingSettings(null, client);

  const stored = (
    storefront: Partial<typeof STOREFRONT_SETTINGS.defaults> = {},
    appLanding: Partial<typeof APP_LANDING_SETTINGS.defaults> = {},
  ) => ({
    store: {},
    storefront: { ...STOREFRONT_SETTINGS.defaults, ...storefront },
    appLanding: { ...APP_LANDING_SETTINGS.defaults, ...appLanding },
  });

  beforeEach(async () => {
    vi.resetAllMocks();
    settings.getSettings.mockResolvedValue(stored());
    cartOwners.forRequest.mockResolvedValue(owner);
    carts.countProducts.mockResolvedValue(0);
    const moduleRef = await Test.createTestingModule({
      providers: [
        HomeService,
        { provide: CatalogService, useValue: catalog },
        { provide: SettingsService, useValue: settings },
        { provide: CartOwnerService, useValue: cartOwners },
        { provide: ShoppingCartRepository, useValue: carts },
      ],
    }).compile();

    service = moduleRef.get(HomeService);
  });

  it('returns the default settings in the Data/Message/ErrorList envelope', async () => {
    await expect(landing()).resolves.toEqual({
      Data: DEFAULT_APP_LANDING_SETTINGS,
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    });
  });

  it('keeps the client contract property names, including AndriodForceUpdate', async () => {
    const { Data } = await landing();

    expect(Data).toHaveProperty('AndriodForceUpdate', false);
    expect(Data).not.toHaveProperty('AndroidForceUpdate');
    expect(Data?.CurrencyNavSelector?.AvailableCurrencies).toEqual([
      { Name: 'Taka', CurrencySymbol: 'tk', Id: 6, CustomProperties: {} },
    ]);
    expect(Data?.LanguageNavSelector?.CurrentLanguageId).toBe(2);
  });

  it('sends the saved storefront and app landing settings', async () => {
    settings.getSettings.mockResolvedValue(
      stored(
        { storeClosed: true, wishlistEnabled: false },
        {
          androidVersion: '6.1.0',
          androidForceUpdate: true,
          logoUrl: 'https://cdn.test/logo.png',
          sliderAutoPlayTimeout: 9,
        },
      ),
    );

    const { Data } = await landing();

    expect(Data).toMatchObject({
      StoreClosed: true,
      WishlistEnabled: false,
      ShoppingCartEnabled: true,
      AndroidVersion: '6.1.0',
      AndriodForceUpdate: true,
      LogoUrl: 'https://cdn.test/logo.png',
      SliderAutoPlayTimeout: 9,
      AllowCustomersToDeleteAccount: false,
    });
  });

  it('sends the saved country code', async () => {
    settings.getSettings.mockResolvedValue(stored({}, { countryCode: '+880' }));

    const { Data } = await landing();

    expect(Data?.CountryCode).toBe('+880');
  });

  it("counts the items in the caller's cart and wishlist", async () => {
    const session = { sub: 7 };
    carts.countProducts.mockImplementation((_owner, type) =>
      Promise.resolve(type === ShoppingCartType.Wishlist ? 2 : 5),
    );

    const { Data } = await service.getAppLandingSettings(
      session as never,
      client,
    );

    expect(cartOwners.forRequest).toHaveBeenCalledWith(session, client);
    expect(carts.countProducts).toHaveBeenCalledWith(
      owner,
      ShoppingCartType.ShoppingCart,
    );
    expect(Data).toMatchObject({
      TotalShoppingCartProducts: 5,
      TotalWishListProducts: 2,
    });
  });

  it('returns a new object, so callers cannot change the defaults', async () => {
    const first = await landing();
    first.Data!.StoreClosed = true;
    first.Data!.CurrencyNavSelector!.CurrentCurrencyId = 99;

    const second = await landing();
    expect(second.Data?.StoreClosed).toBe(false);
    expect(second.Data?.CurrencyNavSelector?.CurrentCurrencyId).toBe(6);
  });

  it('returns the featured products in the Data/Message/ErrorList envelope', async () => {
    catalog.featuredProducts.mockResolvedValue([{ Id: 1001 }]);

    await expect(service.getFeaturedProducts()).resolves.toEqual({
      Data: [{ Id: 1001 }],
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    });
  });

  it('returns no featured products while the setting is off', async () => {
    settings.getSettings.mockResolvedValue(
      stored({}, { showFeaturedProducts: false }),
    );
    catalog.featuredProducts.mockResolvedValue([{ Id: 1001 }]);

    await expect(service.getFeaturedProducts()).resolves.toEqual({
      Data: [],
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    });
    expect(catalog.featuredProducts).not.toHaveBeenCalled();
  });

  it('offers the language it says is current', async () => {
    const { Data } = await landing();
    const selector = Data?.LanguageNavSelector;

    expect(selector?.AvailableLanguages?.map((l) => l.Id)).toContain(
      selector?.CurrentLanguageId,
    );
  });
});
