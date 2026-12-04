import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { DirectoryService } from '../directory/directory.service.js';
import {
  ADDRESS_ADDED_MESSAGE,
  ADDRESS_BOOK_FULL_MESSAGE,
  ADDRESS_DELETED_MESSAGE,
  ADDRESS_UPDATED_MESSAGE,
  CustomerAddressService,
} from './customer-address.service.js';
import { CustomerSessionService } from './customer-session.service.js';
import { MAX_CUSTOMER_ADDRESSES } from './customer.constants.js';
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
const homeDto = {
  Id: 1,
  FirstName: 'Jane',
  LastName: 'Doe',
  Email: null,
  Phone: '+8801700000000',
  DistrictId: 14,
  DistrictName: 'Dhaka',
  CityId: 6,
  CityName: 'Mirpur',
  Area: 'Mirpur 10',
  StreetAddress: 'House 12, Road 5',
  ZipPostalCode: '1216',
};
const form: CustomerAddressFormDto = {
  FirstName: ' Jane ',
  LastName: 'Doe',
  Phone: '+880 1700 000000',
  DistrictId: 14,
  CityId: 6,
  Area: 'Mirpur 10',
  StreetAddress: 'House 12, Road 5',
  ZipPostalCode: '1216',
};
const input = {
  firstName: 'Jane',
  lastName: 'Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  area: 'Mirpur 10',
  streetAddress: 'House 12, Road 5',
  zipPostalCode: '1216',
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
  const directory = { addressChoices: vi.fn(), names: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    sessions.load.mockResolvedValue({ customerId: 7, addresses: [home] });
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });
    directory.names.mockResolvedValue({
      districts: new Map([[14, 'Dhaka']]),
      cities: new Map([[6, 'Mirpur']]),
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerAddressService,
        { provide: CustomerRepository, useValue: customers },
        { provide: CustomerSessionService, useValue: sessions },
        { provide: DirectoryService, useValue: directory },
      ],
    }).compile();
    service = moduleRef.get(CustomerAddressService);
  });

  it('lists the address book with district and city names', async () => {
    await expect(service.list(session)).resolves.toEqual({
      Data: { Addresses: [homeDto], MaxAddresses: MAX_CUSTOMER_ADDRESSES },
      Message: '',
      ErrorList: [''],
    });
    expect(sessions.load).toHaveBeenCalledWith(session);
    expect(directory.names).toHaveBeenCalledWith([6]);
  });

  it('lists an empty address book for customers saved before addresses existed', async () => {
    sessions.load.mockResolvedValue({ customerId: 7 });

    await expect(service.list(session)).resolves.toMatchObject({
      Data: { Addresses: [] },
    });
  });

  it('shows no name for a district or city no longer offered', async () => {
    directory.names.mockResolvedValue({
      districts: new Map(),
      cities: new Map(),
    });

    await expect(service.get(session, 1)).resolves.toMatchObject({
      Data: { DistrictName: null, CityName: null },
    });
  });

  it('adds a normalized, valid address', async () => {
    customers.addAddress.mockResolvedValue({ ...home, addressId: 2 });

    await expect(service.add(session, { Data: form }, now)).resolves.toEqual({
      Data: { ...homeDto, Id: 2 },
      Message: ADDRESS_ADDED_MESSAGE,
      ErrorList: [''],
    });
    expect(directory.addressChoices).toHaveBeenCalledWith(14);
    expect(customers.addAddress).toHaveBeenCalledWith(
      7,
      input,
      MAX_CUSTOMER_ADDRESSES,
      now,
    );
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
      addresses: Array.from({ length: MAX_CUSTOMER_ADDRESSES }, () => home),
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
    customers.updateAddress.mockResolvedValue(home);

    await expect(service.update(session, 1, { Data: form })).resolves.toEqual({
      Data: homeDto,
      Message: ADDRESS_UPDATED_MESSAGE,
      ErrorList: [''],
    });
    expect(customers.updateAddress).toHaveBeenCalledWith(7, 1, input);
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
      Data: { Addresses: [], MaxAddresses: MAX_CUSTOMER_ADDRESSES },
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
