import { Test } from '@nestjs/testing';
import type { Transaction } from '../../database/transaction-runner.js';
import { DirectoryRepository } from '../directory/directory.repository.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingResolverService } from './shipping-resolver.service.js';

const method = {
  shippingMethodId: 1,
  name: 'Inside Dhaka',
  description: '1 to 2 days',
  charge: 80,
  priceVersion: 3,
  active: true,
  archivedAt: null,
};
const dhaka = { districtId: 14, name: 'Dhaka', published: true };
const mirpur = { cityId: 6, districtId: 14, name: 'Mirpur', published: true };
const tx = {} as Transaction;

describe('ShippingResolverService', () => {
  let service: ShippingResolverService;
  const methods = { findMapping: vi.fn(), findById: vi.fn() };
  const directory = {
    findDistrict: vi.fn(),
    findCity: vi.fn(),
    findPublishedCities: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    directory.findDistrict.mockResolvedValue(dhaka);
    directory.findCity.mockResolvedValue(mirpur);
    directory.findPublishedCities.mockResolvedValue([mirpur]);
    methods.findMapping.mockResolvedValue({
      districtId: 14,
      shippingMethodId: 1,
    });
    methods.findById.mockResolvedValue(method);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShippingResolverService,
        { provide: ShippingMethodRepository, useValue: methods },
        { provide: DirectoryRepository, useValue: directory },
      ],
    }).compile();
    service = moduleRef.get(ShippingResolverService);
  });

  const refused = async (code: string, districtId = 14, cityId = 6) => {
    await expect(service.resolve(districtId, cityId)).rejects.toMatchObject({
      status: 422,
      response: { code },
    });
  };

  it("gives the district's method at its charge and version", async () => {
    await expect(service.resolve(14, 6)).resolves.toEqual({
      shippingMethodId: 1,
      name: 'Inside Dhaka',
      description: '1 to 2 days',
      charge: 80,
      priceVersion: 3,
    });
    expect(methods.findMapping).toHaveBeenCalledWith(14);
  });

  it('accepts a district without areas and no area', async () => {
    directory.findPublishedCities.mockResolvedValue([]);

    await expect(service.resolve(14, null)).resolves.toMatchObject({
      charge: 80,
    });
  });

  it('refuses a district or area it cannot deliver to', async () => {
    directory.findDistrict.mockResolvedValueOnce(null);
    await refused('INVALID_DISTRICT_AREA');
    directory.findDistrict.mockResolvedValueOnce({
      ...dhaka,
      published: false,
    });
    await refused('DISTRICT_INACTIVE');
    directory.findCity.mockResolvedValueOnce(null);
    await refused('INVALID_DISTRICT_AREA');
    directory.findCity.mockResolvedValueOnce({ ...mirpur, districtId: 10 });
    await refused('INVALID_DISTRICT_AREA');
    directory.findCity.mockResolvedValueOnce({ ...mirpur, published: false });
    await refused('AREA_INACTIVE');
    await expect(service.resolve(14, null)).rejects.toMatchObject({
      response: { code: 'INVALID_DISTRICT_AREA' },
    });
  });

  it('refuses a district without a usable method', async () => {
    methods.findMapping.mockResolvedValueOnce(null);
    await refused('SHIPPING_NOT_CONFIGURED');
    methods.findById.mockResolvedValueOnce({
      ...method,
      archivedAt: new Date(),
    });
    await refused('SHIPPING_NOT_CONFIGURED');
    methods.findById.mockResolvedValueOnce({ ...method, active: false });
    await refused('SHIPPING_METHOD_INACTIVE');
  });

  it('locks the method before the mapping, and notices a move', async () => {
    await expect(service.lock(14, tx)).resolves.toMatchObject({ charge: 80 });
    expect(methods.findById).toHaveBeenCalledWith(1, tx, 'share');
    expect(methods.findMapping).toHaveBeenLastCalledWith(14, tx, 'share');

    methods.findMapping
      .mockResolvedValueOnce({ districtId: 14, shippingMethodId: 1 })
      .mockResolvedValueOnce({ districtId: 14, shippingMethodId: 2 });
    await expect(service.lock(14, tx)).rejects.toMatchObject({
      status: 409,
      response: { code: 'SHIPPING_METHOD_CHANGED' },
    });
  });
});
