import { Test } from '@nestjs/testing';
import {
  type Transaction,
  TransactionRunner,
} from '../../database/transaction-runner.js';
import { DirectoryRepository } from '../directory/directory.repository.js';
import { ShippingAdminService } from './shipping-admin.service.js';
import {
  DuplicateShippingMethodNameError,
  ShippingMethodRepository,
} from './shipping-method.repository.js';

const method = {
  shippingMethodId: 1,
  name: 'Inside Dhaka',
  description: null,
  displayOrder: 0,
  active: true,
  charge: 80,
  priceVersion: 1,
  archivedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
};
const tx = {} as Transaction;
const ADMIN = 9;

describe('ShippingAdminService', () => {
  let service: ShippingAdminService;
  const methods = {
    nextId: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    addPriceChange: vi.fn(),
    findPriceHistory: vi.fn(),
    findMappings: vi.fn(),
    countMappings: vi.fn(),
    assignDistricts: vi.fn(),
    removeMapping: vi.fn(),
  };
  const directory = { findAllDistricts: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    methods.nextId.mockResolvedValue(1);
    methods.findById.mockResolvedValue(method);
    methods.create.mockResolvedValue(method);
    methods.findAll.mockResolvedValue([method]);
    methods.findMappings.mockResolvedValue([
      { districtId: 14, shippingMethodId: 1 },
    ]);
    methods.countMappings.mockResolvedValue(0);
    directory.findAllDistricts.mockResolvedValue([
      { districtId: 10, name: 'Chattogram', published: false },
      { districtId: 14, name: 'Dhaka', published: true },
    ]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShippingAdminService,
        { provide: ShippingMethodRepository, useValue: methods },
        { provide: DirectoryRepository, useValue: directory },
        {
          provide: TransactionRunner,
          useValue: {
            run: (work: (t: Transaction) => Promise<unknown>) => work(tx),
          },
        },
      ],
    }).compile();
    service = moduleRef.get(ShippingAdminService);
  });

  it('creates a method with the first entry of its price history', async () => {
    await service.createMethod({ name: 'Inside Dhaka', charge: 80 }, ADMIN);

    expect(methods.create).toHaveBeenCalledWith(
      1,
      {
        name: 'Inside Dhaka',
        description: null,
        displayOrder: 0,
        active: true,
        charge: 80,
      },
      tx,
    );
    expect(methods.addPriceChange).toHaveBeenCalledWith(
      {
        shippingMethodId: 1,
        priceVersion: 1,
        previousCharge: null,
        charge: 80,
        changedByCustomerId: ADMIN,
      },
      tx,
    );
  });

  it('reports a taken name with its code', async () => {
    methods.create.mockRejectedValue(
      new DuplicateShippingMethodNameError('Inside Dhaka'),
    );

    await expect(
      service.createMethod({ name: 'Inside Dhaka', charge: 80 }, ADMIN),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'SHIPPING_METHOD_NAME_IN_USE' },
    });
  });

  it('keeps the old charge and raises the version, under a row lock', async () => {
    await service.setCharge(1, { charge: 90 }, ADMIN);

    expect(methods.findById).toHaveBeenCalledWith(1, tx, 'update');
    expect(methods.update).toHaveBeenCalledWith(
      1,
      { charge: 90, priceVersion: 2 },
      tx,
    );
    expect(methods.addPriceChange).toHaveBeenCalledWith(
      {
        shippingMethodId: 1,
        priceVersion: 2,
        previousCharge: 80,
        charge: 90,
        changedByCustomerId: ADMIN,
      },
      tx,
    );
  });

  it('changes nothing for the same charge or an old version', async () => {
    await service.setCharge(1, { charge: 80 }, ADMIN);
    await expect(
      service.setCharge(1, { charge: 90, expectedPriceVersion: 2 }, ADMIN),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'SHIPPING_PRICE_CHANGED' },
    });

    expect(methods.update).not.toHaveBeenCalled();
    expect(methods.addPriceChange).not.toHaveBeenCalled();
  });

  it('archives only a method without districts', async () => {
    methods.countMappings.mockResolvedValueOnce(2);
    await expect(service.archive(1)).rejects.toMatchObject({
      status: 409,
      response: { code: 'SHIPPING_METHOD_IN_USE' },
    });
    expect(methods.update).not.toHaveBeenCalled();

    await service.archive(1);
    expect(methods.update).toHaveBeenCalledWith(
      1,
      { active: false, archivedAt: expect.any(Date) as unknown },
      tx,
    );
  });

  it('refuses to change an archived method, and archives it only once', async () => {
    methods.findById.mockResolvedValue({
      ...method,
      archivedAt: new Date(),
    });

    for (const change of [
      service.setActive(1, true),
      service.setCharge(1, { charge: 1 }, ADMIN),
      service.updateMethod(1, { name: 'x' }),
      service.assignDistricts(1, [14]),
    ]) {
      await expect(change).rejects.toMatchObject({
        status: 409,
        response: { code: 'SHIPPING_METHOD_ARCHIVED' },
      });
    }
    await service.archive(1);
    expect(methods.update).not.toHaveBeenCalled();
    expect(methods.assignDistricts).not.toHaveBeenCalled();
  });

  it('assigns nothing when a district is unknown', async () => {
    await expect(service.assignDistricts(1, [14, 99])).rejects.toMatchObject({
      status: 400,
      response: { errors: ['There is no district with id 99'] },
    });
    expect(methods.assignDistricts).not.toHaveBeenCalled();
  });

  it('lists every district with its method, and the unmapped ones', async () => {
    await expect(service.listDistricts({})).resolves.toMatchObject([
      { districtId: 10, published: false, shippingMethodId: null },
      { districtId: 14, shippingMethodId: 1, charge: 80 },
    ]);
    await expect(
      service.listDistricts({ unmapped: 'true' }),
    ).resolves.toMatchObject([{ districtId: 10 }]);
  });

  it('answers 404 for a missing method or mapping', async () => {
    methods.findById.mockResolvedValue(null);
    methods.removeMapping.mockResolvedValue(false);

    for (const missing of [
      service.getMethod(9),
      service.priceHistory(9),
      service.archive(9),
      service.setActive(9, false),
      service.removeDistrict(10),
    ]) {
      await expect(missing).rejects.toMatchObject({ status: 404 });
    }
  });
});
