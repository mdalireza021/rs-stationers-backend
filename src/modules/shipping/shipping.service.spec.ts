import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DirectoryService } from '../directory/directory.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { DEFAULT_STORE_SETTINGS } from '../settings/store-settings.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingRateRepository } from './shipping-rate.repository.js';
import { type ShippingRequest, ShippingService } from './shipping.service.js';

const standard = {
  shippingMethodId: 1,
  name: 'Standard delivery',
  description: '2 to 4 days',
  displayOrder: 0,
  active: true,
};
const express = {
  ...standard,
  shippingMethodId: 2,
  name: 'Express delivery',
  description: null,
  displayOrder: 1,
};
const request: ShippingRequest = {
  items: [{ isFreeShipping: false }],
  subTotal: 1500,
  districtId: 14,
  cityId: 6,
};

describe('ShippingService', () => {
  let service: ShippingService;
  const methods = { findActive: vi.fn() };
  const rates = { findForAddress: vi.fn() };
  const directory = { addressChoices: vi.fn() };
  const settings = { getStoreSettings: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    methods.findActive.mockResolvedValue([standard, express]);
    rates.findForAddress.mockResolvedValue([
      { shippingMethodId: 1, districtId: null, cityId: null, rate: 120 },
      { shippingMethodId: 1, districtId: 14, cityId: null, rate: 60 },
      { shippingMethodId: 2, districtId: 14, cityId: 6, rate: 150 },
    ]);
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });
    settings.getStoreSettings.mockResolvedValue({
      ...DEFAULT_STORE_SETTINGS,
      freeShippingOverAmount: 2000,
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShippingService,
        { provide: ShippingMethodRepository, useValue: methods },
        { provide: ShippingRateRepository, useValue: rates },
        { provide: DirectoryService, useValue: directory },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();
    service = moduleRef.get(ShippingService);
  });

  it('offers each active method that delivers there, at its most specific rate', async () => {
    await expect(service.getOptions(request)).resolves.toEqual({
      options: [
        {
          shippingMethodId: 1,
          name: 'Standard delivery',
          description: '2 to 4 days',
          rate: 60,
        },
        {
          shippingMethodId: 2,
          name: 'Express delivery',
          description: null,
          rate: 150,
        },
      ],
      freeShipping: false,
      amountToFreeShipping: 500,
    });
    expect(directory.addressChoices).toHaveBeenCalledWith(14);
    expect(rates.findForAddress).toHaveBeenCalledWith([1, 2], 14, 6);
  });

  it('leaves out methods without a rate for the place', async () => {
    // A district without cities, where only Standard has a (default) rate.
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 10, name: 'Chattogram' }],
      cities: [],
    });
    rates.findForAddress.mockResolvedValue([
      { shippingMethodId: 1, districtId: null, cityId: null, rate: 120 },
    ]);

    const result = await service.getOptions({
      ...request,
      districtId: 10,
      cityId: null,
    });

    expect(result.options).toEqual([
      expect.objectContaining({ shippingMethodId: 1, rate: 120 }),
    ]);
    expect(rates.findForAddress).toHaveBeenCalledWith([1, 2], 10, null);
  });

  it('charges nothing when the order ships free', async () => {
    const result = await service.getOptions({ ...request, subTotal: 2000 });

    expect(result.freeShipping).toBe(true);
    expect(result.amountToFreeShipping).toBeNull();
    expect(result.options.map((option) => option.rate)).toEqual([0, 0]);
  });

  it('rejects a place customers cannot choose', async () => {
    for (const [districtId, cityId, error] of [
      [99, null, 'DistrictId must be a published district'],
      [14, null, 'AreaId is required'],
      [14, 4, 'AreaId must be a published area of the district'],
    ] as const) {
      const result = service.getOptions({ ...request, districtId, cityId });
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: { errors: [error] },
      });
    }
    expect(methods.findActive).not.toHaveBeenCalled();
  });
});
