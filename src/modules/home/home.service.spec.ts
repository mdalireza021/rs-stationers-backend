import { Test } from '@nestjs/testing';
import { CatalogService } from '../catalog/catalog.service.js';
import { DEFAULT_APP_LANDING_SETTINGS } from './home.constants.js';
import { HomeService } from './home.service.js';

describe('HomeService', () => {
  let service: HomeService;
  const catalog = { featuredProducts: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [HomeService, { provide: CatalogService, useValue: catalog }],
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

  it('returns a copy, so callers cannot change the defaults', async () => {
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
