import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { AddressModelService } from '../directory/address-model.service.js';
import { DirectoryService } from '../directory/directory.service.js';
import { ADDRESS_SETTINGS } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  ADDRESS_ADDED_MESSAGE,
  ADDRESS_BOOK_FULL_MESSAGE,
  ADDRESS_DELETED_MESSAGE,
  ADDRESS_UPDATED_MESSAGE,
  CustomerAddressService,
} from './customer-address.service.js';
import { CustomerSessionService } from './customer-session.service.js';
import { CustomerRepository } from './customer.repository.js';
import type { CustomerAddressFormDto } from './dto/customer-address.dto.js';
import type { CustomerAddress } from './schemas/customer-address.schema.js';

const session: CustomerTokenClaims = { CustomerId: 7, exp: 2e9, iat: 1.8e9 };
const now = new Date('2026-12-04T12:00:00Z');

const home: CustomerAddress = {
  addressId: 1,
  firstName: 'Jane',
  lastName: 'Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  area: 'Mirpur 10',
  streetAddress: 'House 12, Road 5',
  zipPostalCode: '1216',
  createdAt: new Date('2026-12-01T00:00:00Z'),
};
/** The model of `home`, an address saved before `fullName`. */
const homeDto = {
  Id: 1,
  IsDefaultAddress: true,
  AddressType: 1,
  FullName: 'Jane Doe',
  Email: null,
  Phone: '+8801700000000',
  CountryId: 19,
  CountryName: 'Bangladesh',
  DistrictId: 14,
  DistrictName: 'Dhaka',
  AreaId: 6,
  AreaName: 'Mirpur',
  StreetAddress: 'House 12, Road 5, Mirpur 10',
  ZipPostalCode: '1216',
};
const form: CustomerAddressFormDto = {
  FullName: ' Jane Doe ',
  Phone: '+880 1700 000000',
  DistrictId: 14,
  AreaId: 6,
  StreetAddress: 'House 12, Road 5',
  ZipPostalCode: '1216',
};
const input = {
  addressType: 1,
  fullName: 'Jane Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  streetAddress: 'House 12, Road 5',
  zipPostalCode: '1216',
};
const saved: CustomerAddress = {
  ...input,
  addressId: 2,
  createdAt: now,
};

describe('CustomerAddressService', () => {
  let service: CustomerAddressService;
  const customers = {
    addAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
    findByCustomerId: vi.fn(),
  };
  const sessions = { load: vi.fn() };
  const directory = { addressChoices: vi.fn() };
  const settings = { getAddressSettings: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    sessions.load.mockResolvedValue({ customerId: 7, addresses: [home] });
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });
    settings.getAddressSettings.mockResolvedValue({
      ...ADDRESS_SETTINGS.defaults,
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerAddressService,
        { provide: CustomerRepository, useValue: customers },
        { provide: CustomerSessionService, useValue: sessions },
        { provide: DirectoryService, useValue: directory },
        { provide: SettingsService, useValue: settings },
        AddressModelService,
      ],
    }).compile();
    service = moduleRef.get(CustomerAddressService);
  });

  it('lists the address book as address models', async () => {
    const result = await service.list(session);

    expect(result).toMatchObject({
      Data: { Addresses: [homeDto], MaxAddresses: 10 },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    });
    const [model] = result.Data.Addresses;
    expect(model.AvailableDistricts.map((o) => [o.Value, o.Selected])).toEqual([
      ['0', false],
      ['14', true],
    ]);
    expect(model.AvailableAreas.map((o) => [o.Text, o.Selected])).toEqual([
      ['Select Area', false],
      ['Mirpur', true],
    ]);
    expect(sessions.load).toHaveBeenCalledWith(session);
  });

  it('lists an empty address book for customers saved before addresses existed', async () => {
    sessions.load.mockResolvedValue({ customerId: 7 });

    await expect(service.list(session)).resolves.toMatchObject({
      Data: { Addresses: [] },
    });
  });

  it('shows no name for a district or area no longer offered', async () => {
    directory.addressChoices.mockResolvedValue({ districts: [], cities: [] });

    await expect(service.get(session, 1)).resolves.toMatchObject({
      Data: { DistrictName: null, AreaName: null },
    });
  });

  it('adds a normalized, valid address', async () => {
    customers.addAddress.mockResolvedValue(saved);

    await expect(
      service.add(session, { Data: form }, now),
    ).resolves.toMatchObject({
      Data: { Id: 2, FullName: 'Jane Doe', IsDefaultAddress: false },
      Message: ADDRESS_ADDED_MESSAGE,
    });
    expect(directory.addressChoices).toHaveBeenCalledWith(14);
    expect(customers.addAddress).toHaveBeenCalledWith(7, input, 10, now, false);
  });

  it('makes a new address the default when asked', async () => {
    customers.addAddress.mockResolvedValue(saved);

    await expect(
      service.add(session, { Data: { ...form, IsDefaultAddress: true } }, now),
    ).resolves.toMatchObject({ Data: { IsDefaultAddress: true } });
    expect(customers.addAddress).toHaveBeenCalledWith(7, input, 10, now, true);
  });

  it('rejects an invalid address without saving it', async () => {
    const result = service.add(session, { Data: { ...form, Phone: null } });

    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toMatchObject({
      response: { errors: ['Data.Phone is required'] },
    });
    expect(customers.addAddress).not.toHaveBeenCalled();
  });

  it('refuses an address when the book is full, or fills up meanwhile', async () => {
    sessions.load.mockResolvedValue({
      customerId: 7,
      addresses: Array.from({ length: 10 }, () => home),
    });
    await expect(service.add(session, { Data: form })).rejects.toMatchObject({
      message: ADDRESS_BOOK_FULL_MESSAGE,
    });
    expect(customers.addAddress).not.toHaveBeenCalled();

    sessions.load.mockResolvedValue({ customerId: 7, addresses: [home] });
    customers.addAddress.mockResolvedValue(null);
    await expect(service.add(session, { Data: form })).rejects.toMatchObject({
      message: ADDRESS_BOOK_FULL_MESSAGE,
    });
  });

  it('updates an address of the customer', async () => {
    customers.updateAddress.mockResolvedValue({ ...saved, addressId: 1 });

    await expect(
      service.update(session, 1, { Data: form }),
    ).resolves.toMatchObject({
      Data: { Id: 1, IsDefaultAddress: true },
      Message: ADDRESS_UPDATED_MESSAGE,
    });
    expect(customers.updateAddress).toHaveBeenCalledWith(7, 1, input, false);
  });

  it('answers 404 for an address the customer does not have, before validating', async () => {
    await expect(
      service.update(session, 5, { Data: {} }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.get(session, 5)).rejects.toMatchObject({
      response: { errors: ['There is no address 5 in your address book'] },
    });
    expect(customers.updateAddress).not.toHaveBeenCalled();

    customers.updateAddress.mockResolvedValue(null);
    await expect(
      service.update(session, 1, { Data: form }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes an address and returns the rest', async () => {
    customers.deleteAddress.mockResolvedValue(true);
    customers.findByCustomerId.mockResolvedValue({
      customerId: 7,
      addresses: [],
    });

    await expect(service.remove(session, 1)).resolves.toEqual({
      Data: { Addresses: [], MaxAddresses: 10 },
      Message: ADDRESS_DELETED_MESSAGE,
      ErrorList: [''],
    });
    expect(customers.deleteAddress).toHaveBeenCalledWith(7, 1);
  });

  it('answers 404 when deleting a missing address, and 401 when the account went away', async () => {
    customers.deleteAddress.mockResolvedValue(false);
    await expect(service.remove(session, 3)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    customers.deleteAddress.mockResolvedValue(true);
    customers.findByCustomerId.mockResolvedValue(null);
    await expect(service.remove(session, 1)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
