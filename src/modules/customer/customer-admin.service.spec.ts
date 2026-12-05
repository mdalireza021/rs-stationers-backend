import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ClientSession } from 'mongoose';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CustomerRole } from '../security/permissions.js';
import {
  CustomerAdminService,
  LAST_ADMIN_ERROR,
} from './customer-admin.service.js';
import { CustomerRepository } from './customer.repository.js';
import type { Customer } from './schemas/customer.schema.js';

const now = new Date('2026-12-04T12:00:00Z');
const createdAt = new Date('2026-12-01T00:00:00Z');
const session = { id: 'session' } as unknown as ClientSession;

const jane: Customer = {
  customerId: 7,
  email: 'jane@example.com',
  gender: 'F',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: null,
  streetAddress: null,
  zipPostalCode: null,
  area: null,
  districtId: null,
  cityId: null,
  phone: '+8801700000000',
  newsletter: true,
  failedLoginAttempts: 2,
  lockedUntil: new Date(now.getTime() + 60_000),
  createdAt,
  updatedAt: createdAt,
};

describe('CustomerAdminService', () => {
  let service: CustomerAdminService;
  const customers = {
    findAdminPage: vi.fn(),
    findByCustomerId: vi.fn(),
    updateAccount: vi.fn(),
    lockAdminRoster: vi.fn(),
    countOtherActiveAdmins: vi.fn(),
  };
  const transactions = { run: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    customers.updateAccount.mockResolvedValue(jane);
    customers.countOtherActiveAdmins.mockResolvedValue(1);
    transactions.run.mockImplementation(
      (work: (session: ClientSession) => Promise<unknown>) => work(session),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerAdminService,
        { provide: CustomerRepository, useValue: customers },
        { provide: TransactionRunner, useValue: transactions },
      ],
    }).compile();
    service = moduleRef.get(CustomerAdminService);
  });

  it('lists a page of customers with their filters', async () => {
    customers.findAdminPage.mockResolvedValue({
      items: [jane],
      totalCount: 21,
    });

    await expect(
      service.list(
        {
          pageNumber: 2,
          pageSize: 10,
          q: 'jane',
          role: CustomerRole.Registered,
          active: 'false',
        },
        now,
      ),
    ).resolves.toEqual({
      items: [
        {
          customerId: 7,
          email: 'jane@example.com',
          firstName: 'Jane',
          lastName: 'Doe',
          phone: '+8801700000000',
          // Saved before roles and `active` existed.
          roles: [CustomerRole.Registered],
          active: true,
          lockedOut: true,
          createdAt,
        },
      ],
      pageNumber: 2,
      pageSize: 10,
      totalCount: 21,
      totalPages: 3,
    });
    expect(customers.findAdminPage).toHaveBeenCalledWith(
      { text: 'jane', role: CustomerRole.Registered, active: false },
      { pageNumber: 2, pageSize: 10 },
    );
  });

  it('returns everything about a customer but the password', async () => {
    customers.findByCustomerId.mockResolvedValue({
      ...jane,
      active: false,
      passwordHash: 'never-returned',
      addresses: [
        {
          addressId: 1,
          firstName: 'Jane',
          lastName: 'Doe',
          email: null,
          phone: '+8801700000000',
          districtId: 14,
          cityId: 6,
          area: null,
          streetAddress: 'House 12',
          zipPostalCode: null,
          createdAt,
        },
      ],
    });

    const customer = await service.get(7, now);

    expect(customer).toMatchObject({
      customerId: 7,
      active: false,
      failedLoginAttempts: 2,
      passwordChangedAt: null,
      addresses: [{ addressId: 1, districtId: 14, cityId: 6 }],
    });
    expect(customer).not.toHaveProperty('passwordHash');
  });

  it('answers 404 for an unknown customer', async () => {
    customers.findByCustomerId.mockResolvedValue(null);
    await expect(service.get(9)).rejects.toBeInstanceOf(NotFoundException);

    customers.updateAccount.mockResolvedValue(null);
    await expect(service.unlock(9)).rejects.toMatchObject({
      response: { errors: ['There is no customer with id 9'] },
    });
  });

  it('replaces the roles', async () => {
    const roles = [CustomerRole.Registered, CustomerRole.Administrators];

    await service.setRoles(7, roles, 1);

    expect(customers.updateAccount).toHaveBeenCalledWith(7, { roles });
    expect(transactions.run).not.toHaveBeenCalled();
  });

  it('takes away administration only while another active admin is left', async () => {
    const roles = [CustomerRole.Registered];

    await service.setRoles(7, roles, 1);
    expect(customers.lockAdminRoster).toHaveBeenCalledWith(session);
    expect(customers.countOtherActiveAdmins).toHaveBeenCalledWith(7, session);
    expect(customers.updateAccount).toHaveBeenCalledWith(7, { roles }, session);
    // The roster is written before the administrators are counted.
    expect(customers.lockAdminRoster.mock.invocationCallOrder[0]).toBeLessThan(
      customers.countOtherActiveAdmins.mock.invocationCallOrder[0],
    );

    customers.updateAccount.mockClear();
    customers.countOtherActiveAdmins.mockResolvedValue(0);
    const result = service.setRoles(7, roles, 1);
    await expect(result).rejects.toBeInstanceOf(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: { errors: [LAST_ADMIN_ERROR] },
    });
    expect(customers.updateAccount).not.toHaveBeenCalled();
  });

  it('deactivates only while another active admin is left', async () => {
    customers.countOtherActiveAdmins.mockResolvedValue(0);

    await expect(service.setActive(7, false, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(customers.updateAccount).not.toHaveBeenCalled();

    await service.setActive(7, true, 1);
    expect(transactions.run).toHaveBeenCalledTimes(1);
    expect(customers.updateAccount).toHaveBeenCalledWith(7, { active: true });
  });

  it('keeps Registered, and an administrator their own access', async () => {
    const result = service.setRoles(1, [CustomerRole.Administrators], 1);
    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toMatchObject({
      response: { errors: ['roles must include Registered'] },
    });

    await expect(
      service.setRoles(1, [CustomerRole.Registered], 1),
    ).rejects.toMatchObject({
      response: {
        errors: ['You cannot take away your own ManageCustomers permission'],
      },
    });
    expect(customers.updateAccount).not.toHaveBeenCalled();
  });

  it('activates and deactivates others, but not oneself', async () => {
    await service.setActive(7, false, 1);
    expect(customers.updateAccount).toHaveBeenCalledWith(
      7,
      { active: false },
      session,
    );

    await expect(service.setActive(1, false, 1)).rejects.toMatchObject({
      response: { errors: ['You cannot deactivate your own account'] },
    });
    await service.setActive(1, true, 1);
    expect(customers.updateAccount).toHaveBeenLastCalledWith(1, {
      active: true,
    });
  });

  it('unlocks sign-in', async () => {
    await service.unlock(7);
    expect(customers.updateAccount).toHaveBeenCalledWith(7, {
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
  });
});
