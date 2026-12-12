import { DeviceAssociationService } from '../mobile-api/device-association.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { csvLines } from '../../../test/fixtures/csv.js';
import { EXPORT_READ_LIMIT } from '../../common/csv/csv-export.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { RetryLaterException } from '../../common/exceptions/retry-later.exception.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DirectoryService } from '../directory/directory.service.js';
import { EmailTemplate } from '../email/email-message.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import { CustomerRole } from '../security/permissions.js';
import { CartCleanupService } from '../shopping-cart/cart-cleanup.service.js';
import {
  CustomerAdminService,
  LAST_ADMIN_ERROR,
} from './customer-admin.service.js';
import {
  CustomerRepository,
  DuplicateCustomerContactError,
} from './customer.repository.js';
import { PasswordHasher } from './password-hasher.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import type { Customer } from './schemas/customer.schema.js';

const now = new Date('2026-12-04T12:00:00Z');
const createdAt = new Date('2026-12-01T00:00:00Z');
const session = { id: 'session' } as unknown as Transaction;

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

const devices = {
  signedIn: vi.fn(),
  signedOut: vi.fn(),
  signedOutEverywhere: vi.fn(),
};

describe('CustomerAdminService', () => {
  let service: CustomerAdminService;
  const customers = {
    findAdminPage: vi.fn(),
    findAdminExport: vi.fn(),
    findByCustomerId: vi.fn(),
    updateAccount: vi.fn(),
    lockAdminRoster: vi.fn(),
    countOtherActiveAdmins: vi.fn(),
    create: vi.fn(),
    updateProfile: vi.fn(),
    findTakenContactField: vi.fn(),
    softDelete: vi.fn(),
    setPassword: vi.fn(),
  };
  const transactions = { run: vi.fn() };
  const directory = { addressChoices: vi.fn() };
  const passwords = { hash: vi.fn() };
  const recovery = { available: true, sendRecoveryLink: vi.fn() };
  const outbox = { store: { name: 'Rs Stationers' }, queue: vi.fn() };
  const carts = { discard: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    customers.updateAccount.mockResolvedValue(jane);
    customers.findByCustomerId.mockResolvedValue(jane);
    customers.countOtherActiveAdmins.mockResolvedValue(1);
    customers.findTakenContactField.mockResolvedValue(null);
    directory.addressChoices.mockResolvedValue({ districts: [], cities: [] });
    passwords.hash.mockResolvedValue('new-hash');
    recovery.available = true;
    transactions.run.mockImplementation(
      (work: (session: Transaction) => Promise<unknown>) => work(session),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerAdminService,
        { provide: CustomerRepository, useValue: customers },
        { provide: TransactionRunner, useValue: transactions },
        { provide: DirectoryService, useValue: directory },
        { provide: PasswordHasher, useValue: passwords },
        { provide: PasswordRecoveryService, useValue: recovery },
        { provide: EmailOutbox, useValue: outbox },
        { provide: CartCleanupService, useValue: carts },
        { provide: DeviceAssociationService, useValue: devices },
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
          deleted: false,
          createdAt,
        },
      ],
      pageNumber: 2,
      pageSize: 10,
      totalCount: 21,
      totalPages: 3,
    });
    expect(customers.findAdminPage).toHaveBeenCalledWith(
      {
        text: 'jane',
        role: CustomerRole.Registered,
        active: false,
        deleted: false,
      },
      { pageNumber: 2, pageSize: 10 },
    );
  });

  it('exports the customers that pass the filters, never a password', async () => {
    customers.findAdminExport.mockResolvedValue([
      { ...jane, passwordHash: 'secret-hash' },
    ]);

    const lines = await csvLines(
      await service.export({ q: 'jane', deleted: 'false' }),
    );

    expect(customers.findAdminExport).toHaveBeenCalledWith(
      { text: 'jane', role: undefined, active: undefined, deleted: false },
      EXPORT_READ_LIMIT,
    );
    expect(lines[0]).toBe(
      'customerId,email,firstName,lastName,phone,gender,dateOfBirth,districtId,cityId,newsletter,roles,active,deleted,deletedAt,createdAt',
    );
    // Saved before roles and `active` existed.
    expect(lines[1]).toMatch(/^7,jane@example\.com,Jane,Doe,\+8801700000000,/);
    expect(lines[1]).toContain(`,,true,false,,${createdAt.toISOString()}`);
    expect(lines.join()).not.toContain('secret-hash');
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
    customers.updateAccount.mockResolvedValue(null);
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

  describe('super administrators', () => {
    const superAdmin = { ...jane, roles: [CustomerRole.SuperAdministrators] };
    const admin = {
      ...jane,
      customerId: 1,
      roles: [CustomerRole.Administrators],
    };

    it('cannot be changed by a plain administrator', async () => {
      customers.findByCustomerId.mockImplementation((id: number) =>
        Promise.resolve(id === 7 ? superAdmin : admin),
      );

      await expect(
        service.setPassword(7, 'new-password-1', 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.setActive(7, false, 1)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.remove(7, 1)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.setRoles(7, [CustomerRole.Registered], 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(customers.updateAccount).not.toHaveBeenCalled();
      expect(customers.setPassword).not.toHaveBeenCalled();
    });

    it('keeps the role when another super administrator edits the other roles', async () => {
      customers.findByCustomerId.mockResolvedValue(superAdmin);

      await service.setRoles(7, [CustomerRole.Registered], 2);

      expect(customers.updateAccount).toHaveBeenCalledWith(7, {
        roles: [CustomerRole.Registered, CustomerRole.SuperAdministrators],
      });
    });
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

  describe('create', () => {
    const form = {
      email: ' Jane@Example.com ',
      firstName: 'Jane',
      lastName: 'Doe',
      phone: '+880 1700-000000',
    };

    beforeEach(() => {
      customers.create.mockResolvedValue(jane);
    });

    it('creates a Registered, active customer from the normalized profile', async () => {
      await service.create({ ...form, password: 'secret1' }, now);

      expect(passwords.hash).toHaveBeenCalledWith('secret1');
      expect(customers.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'jane@example.com',
          phone: '+8801700000000',
          gender: null,
        }),
        'new-hash',
        { roles: [CustomerRole.Registered], active: true },
      );
    });

    it('creates a customer without a password, to recover', async () => {
      await service.create(
        {
          ...form,
          roles: [CustomerRole.Registered, CustomerRole.Administrators],
        },
        now,
      );

      expect(passwords.hash).not.toHaveBeenCalled();
      expect(customers.create).toHaveBeenCalledWith(expect.anything(), null, {
        roles: [CustomerRole.Registered, CustomerRole.Administrators],
        active: true,
      });
    });

    it('names fields as the admin API does, and needs Registered', async () => {
      await expect(
        service.create(
          { email: 'nope', phone: '12', roles: [CustomerRole.Administrators] },
          now,
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: {
          errors: [
            'email must be an email',
            'firstName is required',
            'lastName is required',
            'phone must be 7 to 15 digits, optionally starting with +',
            'roles must include Registered',
          ],
        },
      });
      expect(customers.create).not.toHaveBeenCalled();
    });

    it('answers 409 for a taken email, also when a race slips past the check', async () => {
      customers.findTakenContactField.mockResolvedValue('email');
      await expect(service.create(form, now)).rejects.toMatchObject({
        status: 409,
        response: { message: 'Email is already registered' },
      });

      customers.findTakenContactField.mockResolvedValue(null);
      customers.create.mockRejectedValue(
        new DuplicateCustomerContactError('phone'),
      );
      await expect(service.create(form, now)).rejects.toMatchObject({
        status: 409,
        response: {
          errors: ['phone is already registered to another customer'],
        },
      });
    });
  });

  describe('update', () => {
    const form = {
      email: 'jane.new@example.com',
      firstName: 'Jane',
      lastName: 'Doe',
      phone: '+8801700000000',
    };

    it('saves the profile and tells the old address about a new email', async () => {
      customers.updateProfile.mockResolvedValue({
        ...jane,
        email: 'jane.new@example.com',
      });

      const saved = await service.update(7, form, 1, now);

      expect(saved.email).toBe('jane.new@example.com');
      expect(customers.findTakenContactField).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'jane.new@example.com' }),
        7,
      );
      expect(customers.updateProfile).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ email: 'jane.new@example.com' }),
        { emailChanged: true },
      );
      const [[messages]] = outbox.queue.mock.calls as [
        [{ template: string; to: string }[]],
      ];
      expect(messages).toEqual([
        expect.objectContaining({
          template: EmailTemplate.EmailChanged,
          to: 'jane@example.com',
        }),
      ]);
    });

    it('keeps the email without a notice', async () => {
      customers.updateProfile.mockResolvedValue(jane);

      await service.update(7, { ...form, email: 'jane@example.com' }, 1, now);

      expect(customers.updateProfile).toHaveBeenCalledWith(
        7,
        expect.anything(),
        { emailChanged: false },
      );
      expect(outbox.queue).not.toHaveBeenCalled();
    });

    it('leaves your own email to your account', async () => {
      await expect(service.update(7, form, 7, now)).rejects.toMatchObject({
        status: 400,
        response: {
          errors: [
            'Change your own email from your account, with your password',
          ],
        },
      });
      expect(customers.updateProfile).not.toHaveBeenCalled();
    });

    it('answers 409 for a deleted customer', async () => {
      customers.findByCustomerId.mockResolvedValue({ ...jane, deleted: true });

      await expect(service.update(7, form, 1, now)).rejects.toMatchObject({
        status: 409,
        response: { message: 'The customer was deleted' },
      });
    });
  });

  describe('remove', () => {
    it('soft-deletes in the roster transaction, then empties the cart', async () => {
      customers.softDelete.mockResolvedValue({ ...jane, deleted: true });

      await service.remove(7, 1, now);

      expect(customers.lockAdminRoster).toHaveBeenCalledWith(session);
      expect(customers.countOtherActiveAdmins).toHaveBeenCalledWith(7, session);
      expect(customers.softDelete).toHaveBeenCalledWith(7, now, session);
      expect(carts.discard).toHaveBeenCalledWith({
        key: 'customer:7',
        customerId: 7,
        deviceId: null,
      });
    });

    it('still deletes when the cart cannot be emptied', async () => {
      customers.softDelete.mockResolvedValue({ ...jane, deleted: true });
      carts.discard.mockRejectedValue(new Error('down'));

      await expect(service.remove(7, 1, now)).resolves.toBeUndefined();
    });

    it('refuses yourself and the last other administrator', async () => {
      await expect(service.remove(1, 1, now)).rejects.toMatchObject({
        status: 400,
        response: { errors: ['You cannot delete your own account'] },
      });

      customers.countOtherActiveAdmins.mockResolvedValue(0);
      await expect(service.remove(7, 1, now)).rejects.toMatchObject({
        status: 409,
        response: { errors: [LAST_ADMIN_ERROR] },
      });
      expect(customers.softDelete).not.toHaveBeenCalled();
    });

    it('answers 409 when deleted already, 404 when missing', async () => {
      customers.softDelete.mockResolvedValue(null);
      customers.findByCustomerId.mockResolvedValue({ ...jane, deleted: true });
      await expect(service.remove(7, 1, now)).rejects.toMatchObject({
        status: 409,
      });

      customers.findByCustomerId.mockResolvedValue(null);
      await expect(service.remove(7, 1, now)).rejects.toMatchObject({
        status: 404,
      });
      expect(carts.discard).not.toHaveBeenCalled();
    });
  });

  describe('setPassword', () => {
    it("sets another customer's password", async () => {
      customers.setPassword.mockResolvedValue(4);

      await service.setPassword(7, 'secret1', 1, now);

      expect(customers.setPassword).toHaveBeenCalledWith(7, 'new-hash', now);
    });

    it('leaves your own password to your account', async () => {
      await expect(
        service.setPassword(1, 'secret1', 1, now),
      ).rejects.toMatchObject({ status: 400 });
      expect(passwords.hash).not.toHaveBeenCalled();
    });

    it('answers 409 for a deleted customer', async () => {
      customers.findByCustomerId.mockResolvedValue({ ...jane, deleted: true });

      await expect(
        service.setPassword(7, 'secret1', 1, now),
      ).rejects.toMatchObject({ status: 409 });
      expect(customers.setPassword).not.toHaveBeenCalled();
    });
  });

  describe('sendPasswordRecovery', () => {
    it('sends a link to the customer and says where', async () => {
      recovery.sendRecoveryLink.mockResolvedValue(true);

      await expect(service.sendPasswordRecovery(7, now)).resolves.toBe(
        'jane@example.com',
      );
      expect(recovery.sendRecoveryLink).toHaveBeenCalledWith(
        { customerId: 7 },
        now,
      );
    });

    it('says when to try again after a recent link', async () => {
      recovery.sendRecoveryLink.mockResolvedValue(false);
      customers.findByCustomerId.mockResolvedValue({
        ...jane,
        passwordRecoveryRequestedAt: new Date(now.getTime() - 30_000),
      });

      const error = await service
        .sendPasswordRecovery(7, now)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(RetryLaterException);
      expect((error as RetryLaterException).retryAfterSeconds).toBe(90);
    });

    it('refuses an inactive customer, one without email, and a store without email', async () => {
      customers.findByCustomerId.mockResolvedValue({ ...jane, active: false });
      await expect(service.sendPasswordRecovery(7, now)).rejects.toMatchObject({
        status: 409,
      });

      customers.findByCustomerId.mockResolvedValue({ ...jane, email: null });
      await expect(service.sendPasswordRecovery(7, now)).rejects.toMatchObject({
        status: 409,
      });

      customers.findByCustomerId.mockResolvedValue(jane);
      recovery.available = false;
      await expect(service.sendPasswordRecovery(7, now)).rejects.toMatchObject({
        status: 503,
      });
      expect(recovery.sendRecoveryLink).not.toHaveBeenCalled();
    });
  });
});
