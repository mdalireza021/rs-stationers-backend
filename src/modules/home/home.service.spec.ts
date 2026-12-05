import { Test } from '@nestjs/testing';
import { CatalogService } from '../catalog/catalog.service.js';
import {
  APP_LANDING_SETTINGS,
  STOREFRONT_SETTINGS,
} from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import { DEFAULT_APP_LANDING_SETTINGS } from './home.constants.js';
import { HomeService } from './home.service.js';

describe('HomeService', () => {
  let service: HomeService;
  const catalog = { featuredProducts: vi.fn() };
  const settings = { getSettings: vi.fn() };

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
    const moduleRef = await Test.createTestingModule({
      providers: [
        HomeService,
        { provide: CatalogService, useValue: catalog },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();

    service = moduleRef.get(HomeService);
  });

  it('returns the default settings in the Data/Message/ErrorList envelope', async () => {
    await expect(service.getAppLandingSettings()).resolves.toEqual({
      Data: DEFAULT_APP_LANDING_SETTINGS,
      Message: '',
      ErrorList: [''],
    });
  });

  it('keeps the client contract property names, including AndriodForceUpdate', async () => {
    const { Data } = await service.getAppLandingSettings();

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

    const { Data } = await service.getAppLandingSettings();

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

  it('returns a new object, so callers cannot change the defaults', async () => {
    const first = await service.getAppLandingSettings();
    first.Data!.StoreClosed = true;
    first.Data!.CurrencyNavSelector!.CurrentCurrencyId = 99;

    const second = await service.getAppLandingSettings();
    expect(second.Data?.StoreClosed).toBe(false);
    expect(second.Data?.CurrencyNavSelector?.CurrentCurrencyId).toBe(6);
  });

  it('returns the featured products in the Data/Message/ErrorList envelope', async () => {
    catalog.featuredProducts.mockResolvedValue([{ Id: 1001 }]);

    await expect(service.getFeaturedProducts()).resolves.toEqual({
      Data: [{ Id: 1001 }],
      Message: '',
      ErrorList: [''],
    });
  });
});
