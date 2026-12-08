import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DirectoryService } from '../directory/directory.service.js';
import {
  RATE_EXISTS_MESSAGE,
  RATE_NOT_VALID_MESSAGE,
  ShippingAdminService,
} from './shipping-admin.service.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import {
  DuplicateShippingRateError,
  ShippingRateRepository,
} from './shipping-rate.repository.js';

const createdAt = new Date('2026-12-01T00:00:00Z');
const standard = {
  shippingMethodId: 1,
  name: 'Standard delivery',
  description: null,
  displayOrder: 0,
  active: true,
  createdAt,
};
const dhakaRate = {
  shippingRateId: 3,
  shippingMethodId: 1,
  districtId: 14,
  cityId: null,
  rate: 60,
  createdAt,
};

describe('ShippingAdminService', () => {
  let service: ShippingAdminService;
  const methods = {
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const rates = {
    findPage: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    deleteByMethod: vi.fn(),
    upsertDistrictRates: vi.fn(),
    deleteCityRates: vi.fn(),
  };
  const directory = { addressChoices: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    methods.findById.mockResolvedValue(standard);
    rates.findById.mockResolvedValue(dhakaRate);
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShippingAdminService,
        { provide: ShippingMethodRepository, useValue: methods },
        { provide: ShippingRateRepository, useValue: rates },
        { provide: DirectoryService, useValue: directory },
      ],
    }).compile();
    service = moduleRef.get(ShippingAdminService);
  });

  it('creates a method with defaults for anything left out', async () => {
    methods.create.mockResolvedValue(standard);

    await expect(
      service.createMethod({ name: 'Standard delivery', description: '' }),
    ).resolves.toEqual({ ...standard });
    expect(methods.create).toHaveBeenCalledWith({
      name: 'Standard delivery',
      description: null,
      displayOrder: 0,
      active: true,
    });
  });

  it('deletes a method with its rates, or answers 404', async () => {
    methods.delete.mockResolvedValue(true);
    await service.deleteMethod(1);
    expect(rates.deleteByMethod).toHaveBeenCalledWith(1);

    methods.delete.mockResolvedValue(false);
    await expect(service.deleteMethod(9)).rejects.toMatchObject({
      response: {
        message: 'Shipping method not found',
        errors: ['There is no shipping method with id 9'],
      },
    });
  });

  it('creates a rate for a district, a city or by default', async () => {
    rates.create.mockResolvedValue(dhakaRate);

    for (const place of [
      { districtId: 14, cityId: null },
      { districtId: 14, cityId: 6 },
      { districtId: null, cityId: null },
    ]) {
      await service.createRate({ shippingMethodId: 1, ...place, rate: 60 });
      expect(rates.create).toHaveBeenLastCalledWith({
        shippingMethodId: 1,
        ...place,
        rate: 60,
      });
    }
    expect(directory.addressChoices).toHaveBeenCalledTimes(2);
  });

  it('rejects a rate for an unknown method or a place customers cannot choose', async () => {
    methods.findById.mockResolvedValue(null);

    for (const [place, error] of [
      [{ districtId: null, cityId: 6 }, 'cityId needs a districtId'],
      [
        { districtId: 99, cityId: null },
        'districtId must be a published district',
      ],
      [
        { districtId: 14, cityId: 4 },
        'cityId must be a published city of the district',
      ],
    ] as const) {
      const result = service.createRate({
        shippingMethodId: 7,
        ...place,
        rate: 60,
      });
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: {
          message: RATE_NOT_VALID_MESSAGE,
          errors: ['There is no shipping method with id 7', error],
        },
      });
    }
    expect(rates.create).not.toHaveBeenCalled();
  });

  it('answers 409 when the method already has a rate for the place', async () => {
    const input = { shippingMethodId: 1, districtId: 14, cityId: 6, rate: 50 };
    rates.create.mockRejectedValue(new DuplicateShippingRateError(input));

    const result = service.createRate(input);
    await expect(result).rejects.toBeInstanceOf(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: {
        message: RATE_EXISTS_MESSAGE,
        errors: [
          'Shipping method 1 already has a rate for city 6 of district 14',
        ],
      },
    });

    rates.update.mockRejectedValue(
      new DuplicateShippingRateError({
        ...input,
        districtId: null,
        cityId: null,
      }),
    );
    await expect(
      service.updateRate(3, { ...input, districtId: null, cityId: null }),
    ).rejects.toMatchObject({
      response: { errors: ['Shipping method 1 already has a rate by default'] },
    });
  });

  it('answers 404 for a rate that does not exist, before validating', async () => {
    rates.findById.mockResolvedValue(null);

    await expect(
      service.updateRate(9, {
        shippingMethodId: 1,
        districtId: 99,
        cityId: null,
        rate: 1,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getRate(9)).rejects.toBeInstanceOf(NotFoundException);
    expect(directory.addressChoices).not.toHaveBeenCalled();
  });

  it('sets district rates, removing area rates only when asked', async () => {
    rates.upsertDistrictRates.mockResolvedValue([dhakaRate]);
    rates.deleteCityRates.mockResolvedValue(2);
    const form = { shippingMethodId: 1, districtIds: [14], rate: 60 };

    await expect(service.setDistrictRates(form)).resolves.toEqual({
      rates: [dhakaRate],
      removedAreaRates: 0,
    });
    expect(rates.upsertDistrictRates).toHaveBeenCalledWith(1, [14], 60);
    expect(rates.deleteCityRates).not.toHaveBeenCalled();

    await expect(
      service.setDistrictRates({ ...form, removeAreaRates: true }),
    ).resolves.toMatchObject({ removedAreaRates: 2 });
    expect(rates.deleteCityRates).toHaveBeenCalledWith(1, [14]);
  });

  it('saves no district rate when the method or any district is invalid', async () => {
    methods.findById.mockResolvedValue(null);

    await expect(
      service.setDistrictRates({
        shippingMethodId: 7,
        districtIds: [14, 98, 99],
        rate: 60,
      }),
    ).rejects.toMatchObject({
      response: {
        message: RATE_NOT_VALID_MESSAGE,
        errors: [
          'There is no shipping method with id 7',
          'District 98 is not a published district',
          'District 99 is not a published district',
        ],
      },
    });
    expect(rates.upsertDistrictRates).not.toHaveBeenCalled();
  });

  it('lists a page of rates', async () => {
    rates.findPage.mockResolvedValue({ items: [dhakaRate], totalCount: 21 });

    await expect(
      service.listRates({ pageNumber: 2, pageSize: 10, districtId: 14 }),
    ).resolves.toEqual({
      items: [dhakaRate],
      pageNumber: 2,
      pageSize: 10,
      totalCount: 21,
      totalPages: 3,
    });
    expect(rates.findPage).toHaveBeenCalledWith(
      { shippingMethodId: undefined, districtId: 14 },
      { pageNumber: 2, pageSize: 10 },
    );
  });
});
