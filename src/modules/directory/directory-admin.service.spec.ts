import { Test } from '@nestjs/testing';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { ShippingMethodRepository } from '../shipping/shipping-method.repository.js';
import { DirectoryAdminService } from './directory-admin.service.js';
import {
  DirectoryRepository,
  DuplicatePlaceNameError,
} from './directory.repository.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

const district = (change: Partial<District> = {}): District => ({
  districtId: 14,
  name: 'Dhaka',
  published: true,
  displayOrder: 0,
  ...change,
});
const city = (change: Partial<City> = {}): City => ({
  cityId: 6,
  districtId: 14,
  name: 'Mirpur',
  published: true,
  displayOrder: 0,
  ...change,
});

describe('DirectoryAdminService', () => {
  let service: DirectoryAdminService;
  const directory = {
    findDistrictPage: vi.fn(),
    findDistrict: vi.fn(),
    countCitiesByDistrict: vi.fn(),
    findCities: vi.fn(),
    findCity: vi.fn(),
    createDistrict: vi.fn(),
    updateDistrict: vi.fn(),
    deleteUnpublishedDistrict: vi.fn(),
    createCity: vi.fn(),
    updateCity: vi.fn(),
    deleteUnpublishedCity: vi.fn(),
  };
  const shipping = { findMapping: vi.fn() };
  const customers = { countUsingPlace: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    directory.findDistrict.mockResolvedValue(district());
    directory.findCity.mockResolvedValue(city());
    directory.findCities.mockResolvedValue([city()]);
    directory.countCitiesByDistrict.mockResolvedValue(new Map());
    directory.deleteUnpublishedDistrict.mockResolvedValue(true);
    directory.deleteUnpublishedCity.mockResolvedValue(true);
    shipping.findMapping.mockResolvedValue(null);
    customers.countUsingPlace.mockResolvedValue(0);

    const moduleRef = await Test.createTestingModule({
      providers: [
        DirectoryAdminService,
        { provide: DirectoryRepository, useValue: directory },
        { provide: ShippingMethodRepository, useValue: shipping },
        { provide: CustomerRepository, useValue: customers },
        { provide: IdSequenceService, useValue: {} },
        { provide: TransactionRunner, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(DirectoryAdminService);
  });

  describe('listDistricts', () => {
    it('pages districts with their number of cities', async () => {
      directory.findDistrictPage.mockResolvedValue({
        items: [district(), district({ districtId: 10, name: 'Chattogram' })],
        totalCount: 21,
      });
      directory.countCitiesByDistrict.mockResolvedValue(new Map([[14, 3]]));

      const page = await service.listDistricts({
        pageNumber: 2,
        pageSize: 10,
        q: 'a',
        published: 'false',
      });

      expect(directory.findDistrictPage).toHaveBeenCalledWith(
        { text: 'a', published: false },
        { pageNumber: 2, pageSize: 10 },
      );
      expect(page).toMatchObject({
        pageNumber: 2,
        pageSize: 10,
        totalCount: 21,
        totalPages: 3,
      });
      expect(page.items.map((d) => d.cityCount)).toEqual([3, 0]);
    });
  });

  describe('writes', () => {
    it('creates a district published, first in display order, by default', async () => {
      directory.createDistrict.mockImplementation(
        (input: Omit<District, 'districtId'>) =>
          Promise.resolve({ districtId: 70, ...input }),
      );

      const created = await service.createDistrict({ name: 'Gazipur' });

      expect(directory.createDistrict).toHaveBeenCalledWith({
        name: 'Gazipur',
        published: true,
        displayOrder: 0,
      });
      expect(created).toEqual({
        districtId: 70,
        name: 'Gazipur',
        published: true,
        displayOrder: 0,
        cityCount: 0,
        cities: [],
      });
    });

    it('answers 409 for a name another place has', async () => {
      directory.createCity.mockRejectedValue(
        new DuplicatePlaceNameError('mirpur'),
      );

      await expect(
        service.createCity(14, { name: 'mirpur' }),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          message: 'Name is already in use',
          errors: ['Another place here is named mirpur'],
        },
      });
    });

    it('answers 404 for a city of a missing district', async () => {
      directory.findDistrict.mockResolvedValue(null);

      await expect(
        service.createCity(70, { name: 'Tongi' }),
      ).rejects.toMatchObject({
        status: 404,
        response: { message: 'District not found' },
      });
      expect(directory.createCity).not.toHaveBeenCalled();
    });

    it('answers 404 when updating a missing city', async () => {
      directory.updateCity.mockResolvedValue(null);

      await expect(
        service.updateCity(70, { name: 'Tongi' }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('deleteDistrict', () => {
    it('deletes an unpublished district nothing uses', async () => {
      directory.findDistrict.mockResolvedValue(district({ published: false }));

      await service.deleteDistrict(14);

      expect(shipping.findMapping).toHaveBeenCalledWith(14);
      expect(customers.countUsingPlace).toHaveBeenCalledWith({
        districtId: 14,
      });
      expect(directory.deleteUnpublishedDistrict).toHaveBeenCalledWith(14);
    });

    it('refuses a published district', async () => {
      await expect(service.deleteDistrict(14)).rejects.toMatchObject({
        status: 409,
        response: {
          message: 'The place cannot be deleted',
          errors: [expect.stringContaining('unpublish it first')],
        },
      });
      expect(directory.deleteUnpublishedDistrict).not.toHaveBeenCalled();
    });

    it('refuses a district with cities', async () => {
      directory.findDistrict.mockResolvedValue(district({ published: false }));
      directory.countCitiesByDistrict.mockResolvedValue(new Map([[14, 1]]));

      await expect(service.deleteDistrict(14)).rejects.toMatchObject({
        status: 409,
        response: {
          errors: ['District 14 has 1 city; delete them first'],
        },
      });
    });

    it('says how many customers use it', async () => {
      directory.findDistrict.mockResolvedValue(district({ published: false }));
      customers.countUsingPlace.mockResolvedValue(1);

      await expect(service.deleteDistrict(14)).rejects.toMatchObject({
        status: 409,
        response: {
          errors: ['1 customer use district 14; keep it unpublished instead'],
        },
      });
      expect(directory.deleteUnpublishedDistrict).not.toHaveBeenCalled();
    });

    it('refuses while a shipping method delivers to it', async () => {
      directory.findDistrict.mockResolvedValue(district({ published: false }));
      shipping.findMapping.mockResolvedValue({
        districtId: 14,
        shippingMethodId: 1,
      });

      await expect(service.deleteDistrict(14)).rejects.toMatchObject({
        status: 409,
      });
      expect(directory.deleteUnpublishedDistrict).not.toHaveBeenCalled();
    });

    it('refuses when it was published again meanwhile', async () => {
      directory.findDistrict.mockResolvedValue(district({ published: false }));
      directory.deleteUnpublishedDistrict.mockResolvedValue(false);

      await expect(service.deleteDistrict(14)).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('deleteCity', () => {
    it('deletes an unpublished city nothing uses', async () => {
      directory.findCity.mockResolvedValue(city({ published: false }));

      await service.deleteCity(6);

      expect(customers.countUsingPlace).toHaveBeenCalledWith({ cityId: 6 });
      expect(directory.deleteUnpublishedCity).toHaveBeenCalledWith(6);
    });

    it('answers 404 for a missing city', async () => {
      directory.findCity.mockResolvedValue(null);

      await expect(service.deleteCity(6)).rejects.toMatchObject({
        status: 404,
        response: { message: 'City not found' },
      });
    });

    it('refuses a city a customer address uses', async () => {
      directory.findCity.mockResolvedValue(city({ published: false }));
      customers.countUsingPlace.mockResolvedValue(2);

      await expect(service.deleteCity(6)).rejects.toMatchObject({
        response: {
          errors: ['2 customers use city 6; keep it unpublished instead'],
        },
      });
    });
  });
});
