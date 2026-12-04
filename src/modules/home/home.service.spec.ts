import { Test } from '@nestjs/testing';
import { DEFAULT_APP_LANDING_SETTINGS } from './home.constants.js';
import { HomeService } from './home.service.js';

describe('HomeService', () => {
  let service: HomeService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [HomeService],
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
});
