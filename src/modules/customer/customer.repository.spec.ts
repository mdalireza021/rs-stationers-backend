import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { customers } from '../../database/schema/customer.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { AddressType } from '../directory/address.constants.js';
import { CustomerRole } from '../security/permissions.js';
import {
  CustomerRepository,
  DuplicateCustomerContactError,
  LOGIN_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from './customer.repository.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

const profile = (extra: Partial<CustomerProfile> = {}): CustomerProfile => ({
  email: 'jane@example.com',
  gender: null,
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: null,
  streetAddress: null,
  zipPostalCode: null,
  area: null,
  districtId: 1,
  cityId: null,
  phone: '01711000000',
  newsletter: null,
  ...extra,
});

const address = (extra = {}) => ({
  addressType: AddressType.Home,
  fullName: 'Jane Doe',
  email: null,
  phone: '01711000000',
  districtId: 1,
  cityId: null,
  streetAddress: 'Road 1',
  zipPostalCode: null,
  ...extra,
});

const now = new Date('2026-06-01T12:00:00Z');

describe('CustomerRepository', () => {
  let testDb: TestDatabase;
  let repo: CustomerRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new CustomerRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(customers);
  });

  describe('create', () => {
    it('stores a Registered, active customer without leaking the hash', async () => {
      const created = await repo.create(
        profile({ email: ' Jane@Example.COM ' }),
        'hash',
      );
      expect(created).toMatchObject({
        email: 'jane@example.com',
        roles: [CustomerRole.Registered],
        active: true,
        tokenVersion: 0,
      });
      expect(created).not.toHaveProperty('passwordHash');
      expect(
        await repo.findByCustomerId(created.customerId),
      ).not.toHaveProperty('passwordHash');
    });

    it('rejects a taken email or phone, but allows several without one', async () => {
      await repo.create(profile(), 'h');
      await expect(
        repo.create(profile({ phone: '01800000000' }), 'h'),
      ).rejects.toMatchObject({
        field: 'email',
      });
      await expect(
        repo.create(profile({ email: 'x@y.com' }), 'h'),
      ).rejects.toBeInstanceOf(DuplicateCustomerContactError);
      await repo.create(profile({ email: null, phone: null }), null);
      await expect(
        repo.create(profile({ email: null, phone: null }), null),
      ).resolves.toBeTruthy();
    });

    it('finds the contact field another customer uses', async () => {
      const a = await repo.create(profile(), 'h');
      expect(
        await repo.findTakenContactField({
          email: 'JANE@example.com',
          phone: null,
        }),
      ).toBe('email');
      expect(
        await repo.findTakenContactField({ email: null, phone: '01711000000' }),
      ).toBe('phone');
      expect(
        await repo.findTakenContactField(
          { email: 'jane@example.com', phone: null },
          a.customerId,
        ),
      ).toBeNull();
    });
  });

  describe('sign-in attempts', () => {
    it('reserves attempts, locks on the last allowed one, and reports the lockout', async () => {
      const c = await repo.create(profile(), 'secret-hash');
      const key = { email: 'jane@example.com' };
      const first = await repo.reserveLoginAttempt(key, now);
      expect(first).toMatchObject({
        status: 'reserved',
        customer: { passwordHash: 'secret-hash', failedLoginAttempts: 1 },
      });
      for (let i = 2; i < MAX_FAILED_LOGIN_ATTEMPTS; i++)
        await repo.reserveLoginAttempt(key, now);
      const locking = await repo.reserveLoginAttempt(key, now);
      expect(locking).toMatchObject({
        status: 'reserved',
        customer: { failedLoginAttempts: 0 },
      });
      const locked = await repo.reserveLoginAttempt(key, now);
      expect(locked).toEqual({
        status: 'locked',
        lockedUntil: new Date(now.getTime() + LOGIN_LOCKOUT_MS),
      });
      const later = new Date(now.getTime() + LOGIN_LOCKOUT_MS + 1);
      expect(
        (await repo.reserveLoginAttempt({ customerId: c.customerId }, later))
          .status,
      ).toBe('reserved');
      expect(
        await repo.reserveLoginAttempt({ email: 'nobody@example.com' }, now),
      ).toEqual({ status: 'unknown' });
    });

    it('never lets concurrent attempts check more passwords than allowed', async () => {
      await repo.create(profile(), 'h');
      const results = await Promise.all(
        Array.from({ length: 12 }, () =>
          repo.reserveLoginAttempt({ email: 'jane@example.com' }, now),
        ),
      );
      expect(results.filter((r) => r.status === 'reserved')).toHaveLength(
        MAX_FAILED_LOGIN_ATTEMPTS,
      );
    });

    it('lifts the count with resetFailedLogins', async () => {
      const c = await repo.create(profile(), 'h');
      await repo.reserveLoginAttempt({ customerId: c.customerId }, now);
      await repo.resetFailedLogins(c.customerId);
      expect(
        (await repo.findByCustomerId(c.customerId))?.failedLoginAttempts,
      ).toBe(0);
    });
  });

  describe('profile and password', () => {
    it('updates the profile and reports duplicates and missing customers', async () => {
      const a = await repo.create(profile(), 'h');
      await repo.create(
        profile({ email: 'b@example.com', phone: '01900000000' }),
        'h',
      );
      expect(
        (
          await repo.updateProfile(a.customerId, profile({ firstName: 'J' }), {
            emailChanged: false,
          })
        )?.firstName,
      ).toBe('J');
      await expect(
        repo.updateProfile(a.customerId, profile({ email: 'b@example.com' }), {
          emailChanged: false,
        }),
      ).rejects.toBeInstanceOf(DuplicateCustomerContactError);
      expect(
        await repo.updateProfile(999, profile(), { emailChanged: false }),
      ).toBeNull();
    });

    it('sets a password, raising the token version each time', async () => {
      const c = await repo.create(profile(), 'h');
      expect(await repo.setPassword(c.customerId, 'h2', now)).toBe(1);
      expect(await repo.setPassword(c.customerId, 'h3', now)).toBe(2);
      expect(await repo.setPassword(999, 'x', now)).toBeNull();
    });

    it('recovers a password once with a valid, unexpired token, with a cooldown', async () => {
      const c = await repo.create(profile(), 'h');
      const expires = new Date(now.getTime() + 3_600_000);
      const key = { email: 'jane@example.com' };
      expect(
        await repo.startPasswordRecovery(key, 'tok', expires, now, 60_000),
      ).toMatchObject({ customerId: c.customerId });
      expect(
        await repo.startPasswordRecovery(key, 'tok2', expires, now, 60_000),
      ).toBeNull();
      expect(await repo.findByPasswordRecoveryToken('tok', now)).toMatchObject({
        email: 'jane@example.com',
      });
      expect(
        await repo.findByPasswordRecoveryToken(
          'tok',
          new Date(expires.getTime() + 1),
        ),
      ).toBeNull();
      expect(await repo.completePasswordRecovery('tok', 'newhash', now)).toBe(
        c.customerId,
      );
      expect(
        await repo.completePasswordRecovery('tok', 'again', now),
      ).toBeNull();
    });
  });

  describe('address book', () => {
    it('adds addresses under increasing ids up to the limit, ignoring the default flag unless asked', async () => {
      const c = await repo.create(profile(), 'h');
      const a1 = await repo.addAddress(c.customerId, address(), 2, now, true);
      const a2 = await repo.addAddress(
        c.customerId,
        address({ streetAddress: 'Road 2' }),
        2,
        now,
      );
      expect(a1).toMatchObject({ addressId: 1, createdAt: now });
      expect(a2?.addressId).toBe(2);
      expect(await repo.addAddress(c.customerId, address(), 2, now)).toBeNull();
      const stored = await repo.findByCustomerId(c.customerId);
      expect(stored?.defaultAddressId).toBe(1);
      expect(stored?.addresses).toHaveLength(2);
      expect(stored?.addresses?.[0].createdAt).toEqual(now);
    });

    it('never exceeds the limit under concurrency', async () => {
      const c = await repo.create(profile(), 'h');
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          repo.addAddress(c.customerId, address(), 3, now),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(3);
      expect(
        new Set(results.filter(Boolean).map((r) => r!.addressId)).size,
      ).toBe(3);
    });

    it('updates an address keeping its id and date, dropping legacy fields', async () => {
      const c = await repo.create(profile(), 'h');
      await repo.addAddress(c.customerId, address(), 5, now);
      await testDb.db.execute(
        (await import('drizzle-orm'))
          .sql`update customers set addresses = jsonb_set(addresses, '{0,firstName}', '"Old"')`,
      );
      const saved = await repo.updateAddress(
        c.customerId,
        1,
        address({ streetAddress: 'New road' }),
        true,
      );
      expect(saved).toMatchObject({
        addressId: 1,
        streetAddress: 'New road',
        createdAt: now,
      });
      expect(saved).not.toHaveProperty('firstName');
      expect(
        (await repo.findByCustomerId(c.customerId))?.defaultAddressId,
      ).toBe(1);
      expect(await repo.updateAddress(c.customerId, 99, address())).toBeNull();
    });

    it('deletes an address, keeping the others in order', async () => {
      const c = await repo.create(profile(), 'h');
      for (const street of ['A', 'B', 'C'])
        await repo.addAddress(
          c.customerId,
          address({ streetAddress: street }),
          5,
          now,
        );
      expect(await repo.deleteAddress(c.customerId, 2)).toBe(true);
      expect(await repo.deleteAddress(c.customerId, 2)).toBe(false);
      expect(
        (await repo.findByCustomerId(c.customerId))?.addresses?.map(
          (a) => a.streetAddress,
        ),
      ).toEqual(['A', 'C']);
    });

    it('counts customers using a district or city, in profile or address book', async () => {
      const a = await repo.create(profile({ districtId: 7 }), 'h');
      const b = await repo.create(
        profile({ email: 'b@x.com', phone: '1', districtId: 1 }),
        'h',
      );
      await repo.addAddress(
        b.customerId,
        address({ districtId: 7, cityId: 70 }),
        5,
        now,
      );
      expect(a.customerId).toBeTruthy();
      expect(await repo.countUsingPlace({ districtId: 7 })).toBe(2);
      expect(await repo.countUsingPlace({ cityId: 70 })).toBe(1);
      expect(await repo.countUsingPlace({ districtId: 99 })).toBe(0);
    });
  });

  describe('admin', () => {
    it('lists newest first with text, role, active and deleted filters', async () => {
      await repo.create(profile(), 'h');
      const bob = await repo.create(
        profile({ email: 'bob@shop.com', firstName: 'Bob', phone: '019' }),
        'h',
        { roles: [CustomerRole.Registered, CustomerRole.Administrators] },
      );
      await repo.create(
        profile({ email: 'carl@shop.com', phone: '018' }),
        'h',
        { active: false },
      );
      const page = { pageNumber: 1, pageSize: 10 };
      const emails = async (q: object) =>
        (await repo.findAdminPage(q, page)).items.map((c) => c.email);
      expect((await emails({}))[0]).toBe('carl@shop.com');
      expect(await emails({ text: 'BOB' })).toEqual(['bob@shop.com']);
      expect(await emails({ text: 'bob@' })).toEqual(['bob@shop.com']);
      expect(await emails({ text: String(bob.customerId) })).toEqual([
        'bob@shop.com',
      ]);
      expect(await emails({ role: CustomerRole.Administrators })).toEqual([
        'bob@shop.com',
      ]);
      expect(await emails({ active: false })).toEqual(['carl@shop.com']);
      expect(await emails({ deleted: true })).toEqual([]);
      expect(await repo.findAdminExport({}, 2)).toHaveLength(2);
      expect(await repo.findIdsByEmailPrefix('BOB')).toEqual([bob.customerId]);
      expect(
        await repo.findContacts([bob.customerId, bob.customerId]),
      ).toHaveLength(1);
    });

    it('soft-deletes keeping the contact for orders and freeing the email', async () => {
      const c = await repo.create(profile(), 'h');
      await repo.addAddress(c.customerId, address(), 5, now);
      const deleted = await repo.softDelete(c.customerId, now);
      expect(deleted).toMatchObject({
        deleted: true,
        deletedAt: now,
        deletedEmail: 'jane@example.com',
        deletedPhone: '01711000000',
        email: null,
        phone: null,
        active: false,
        tokenVersion: 1,
        addresses: [],
      });
      expect(await repo.softDelete(c.customerId, now)).toBeNull();
      await expect(repo.create(profile(), 'h')).resolves.toBeTruthy();
    });

    it('changes the account, raising the token version on deactivation', async () => {
      const c = await repo.create(profile(), 'h');
      expect(
        (
          await repo.updateAccount(c.customerId, {
            roles: [CustomerRole.Registered, CustomerRole.Administrators],
          })
        )?.tokenVersion,
      ).toBe(0);
      expect(
        (await repo.updateAccount(c.customerId, { active: false }))
          ?.tokenVersion,
      ).toBe(1);
      expect(await repo.updateAccount(999, { active: false })).toBeNull();
    });

    it('adds a role keeping Registered, once', async () => {
      const c = await repo.create(profile(), 'h');
      expect(
        await repo.addRole('jane@example.com', CustomerRole.Administrators),
      ).toBe(true);
      expect(
        await repo.addRole('jane@example.com', CustomerRole.Administrators),
      ).toBe(true);
      expect((await repo.findByCustomerId(c.customerId))?.roles).toEqual([
        CustomerRole.Registered,
        CustomerRole.Administrators,
      ]);
      expect(
        await repo.addRole('nobody@example.com', CustomerRole.Administrators),
      ).toBe(false);
    });

    it('counts the other active administrators and serialises roster changes', async () => {
      const a = await repo.create(profile(), 'h', {
        roles: [CustomerRole.Registered, CustomerRole.Administrators],
      });
      await repo.create(profile({ email: 'b@x.com', phone: '1' }), 'h', {
        roles: [CustomerRole.Registered, CustomerRole.Administrators],
      });
      await repo.create(profile({ email: 'c@x.com', phone: '2' }), 'h', {
        roles: [CustomerRole.Registered, CustomerRole.Administrators],
        active: false,
      });
      expect(await repo.countOtherActiveAdmins(a.customerId)).toBe(1);
      await testDb.db.transaction(async (tx) => {
        await repo.lockAdminRoster(tx);
        await repo.lockAdminRoster(tx);
      });
    });
  });
});
