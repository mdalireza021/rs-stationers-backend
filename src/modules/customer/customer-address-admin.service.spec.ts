import { Test } from '@nestjs/testing';
import { DirectoryService } from '../directory/directory.service.js';
import { ADDRESS_SETTINGS } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import { CustomerAddressAdminService } from './customer-address-admin.service.js';
import { CustomerRepository } from './customer.repository.js';
import type { CustomerAddress } from './schemas/customer-address.schema.js';
import type { Customer } from './schemas/customer.schema.js';

const now = new Date('2026-12-04T12:00:00Z');
const address: CustomerAddress = {
  addressId: 1,
  fullName: 'Jane Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  streetAddress: 'House 12',
  zipPostalCode: null,
  createdAt: now,
};
const jane = { customerId: 7, addresses: [address] } as Customer;
const form = {
  fullName: ' Jane Doe ',
  phone: '+880 1700-000000',
  districtId: 14,
  cityId: 6,
  streetAddress: 'House 12',
};

describe('CustomerAddressAdminService', () => {
  let service: CustomerAddressAdminService;
  const customers = {
    findByCustomerId: vi.fn(),
    addAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
  };
  const directory = { addressChoices: vi.fn() };
  const settings = { getAddressSettings: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    customers.findByCustomerId.mockResolvedValue(jane);
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });
    settings.getAddressSettings.mockResolvedValue({
      ...ADDRESS_SETTINGS.defaults,
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerAddressAdminService,
        { provide: CustomerRepository, useValue: customers },
        { provide: DirectoryService, useValue: directory },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();
    service = moduleRef.get(CustomerAddressAdminService);
  });

  it('lists and gets addresses, 404 for a missing one', async () => {
    await expect(service.list(7)).resolves.toEqual([
      expect.objectContaining({ addressId: 1 }),
    ]);
    await expect(service.get(7, 1)).resolves.toMatchObject({ addressId: 1 });
    await expect(service.get(7, 2)).rejects.toMatchObject({
      status: 404,
      response: { errors: ['Customer 7 has no address 2'] },
    });

    customers.findByCustomerId.mockResolvedValue(null);
    await expect(service.list(7)).rejects.toMatchObject({ status: 404 });
  });

  it('adds the normalized address', async () => {
    customers.addAddress.mockResolvedValue({ ...address, addressId: 2 });

    await expect(service.add(7, form, now)).resolves.toMatchObject({
      addressId: 2,
    });
    expect(customers.addAddress).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        fullName: 'Jane Doe',
        phone: '+8801700000000',
      }),
      10,
      now,
      false,
    );
  });

  it('names broken rules as the admin API does', async () => {
    await expect(
      service.add(7, { ...form, cityId: 99 }, now),
    ).rejects.toMatchObject({
      status: 400,
      response: { errors: ['cityId must be a published city of the district'] },
    });
    expect(customers.addAddress).not.toHaveBeenCalled();
  });

  it('answers 409 for a full address book and a deleted customer', async () => {
    customers.findByCustomerId.mockResolvedValue({
      ...jane,
      addresses: Array.from({ length: 10 }, (_, i) => ({
        ...address,
        addressId: i + 1,
      })),
    });
    await expect(service.add(7, form, now)).rejects.toMatchObject({
      status: 409,
      response: { message: 'The address book is full' },
    });

    customers.findByCustomerId.mockResolvedValue({ ...jane, deleted: true });
    await expect(service.update(7, 1, form)).rejects.toMatchObject({
      status: 409,
      response: { message: 'The customer was deleted' },
    });
  });

  it('deletes an address, 404 when there is none and 409 when deleted', async () => {
    customers.deleteAddress.mockResolvedValue(true);
    await expect(service.remove(7, 1)).resolves.toBeUndefined();

    customers.deleteAddress.mockResolvedValue(false);
    await expect(service.remove(7, 2)).rejects.toMatchObject({ status: 404 });

    customers.findByCustomerId.mockResolvedValue({ ...jane, deleted: true });
    await expect(service.remove(7, 1)).rejects.toMatchObject({ status: 409 });
  });
});
