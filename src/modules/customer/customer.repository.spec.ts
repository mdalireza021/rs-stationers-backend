import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { ClientSession } from 'mongoose';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { Counter } from '../../database/schemas/counter.schema.js';
import {
  ADMIN_ROSTER_COUNTER,
  CustomerRepository,
  LOGIN_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from './customer.repository.js';
import type { CustomerAddressInput } from './schemas/customer-address.schema.js';
import { Customer } from './schemas/customer.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });

const input: CustomerAddressInput = {
  addressType: 1,
  fullName: 'Jane Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  streetAddress: 'House 12',
  zipPostalCode: null,
};
const now = new Date('2026-12-04T12:00:00Z');
/** Customer 7, unless deleted: only such customers change. */
const LIVE_7 = { customerId: 7, deleted: { $ne: true } };
const NOT_FULL = { ...LIVE_7, 'addresses.9': { $exists: false } };

/** An email or phone match as the repository writes it, for the partial index. */
const indexed = (value: string) => ({
  $eq: value,
  $type: 'string',
  $gt: '',
});

describe('CustomerRepository', () => {
  const model = {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    countDocuments: vi.fn(),
  };
  const counters = { updateOne: vi.fn() };
  let repository: CustomerRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerRepository,
        { provide: getModelToken(Customer.name), useValue: model },
        { provide: getModelToken(Counter.name), useValue: counters },
        { provide: IdSequenceService, useValue: { next: vi.fn() } },
      ],
    }).compile();
    repository = moduleRef.get(CustomerRepository);
  });

  describe('addAddress', () => {
    it('takes the next address id, then adds the address, both while not full', async () => {
      model.findOneAndUpdate.mockReturnValue(lean({ lastAddressId: 3 }));
      model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));

      await expect(repository.addAddress(7, input, 10, now)).resolves.toEqual({
        ...input,
        addressId: 3,
        createdAt: now,
      });
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        NOT_FULL,
        { $inc: { lastAddressId: 1 } },
        { returnDocument: 'after', projection: { lastAddressId: 1 } },
      );
      expect(model.updateOne).toHaveBeenCalledWith(NOT_FULL, {
        $push: { addresses: { ...input, addressId: 3, createdAt: now } },
      });
    });

    it('returns null when the address book is full', async () => {
      model.findOneAndUpdate.mockReturnValue(lean(null));
      await expect(
        repository.addAddress(7, input, 10, now),
      ).resolves.toBeNull();
      expect(model.updateOne).not.toHaveBeenCalled();

      // Filled up between the two steps.
      model.findOneAndUpdate.mockReturnValue(lean({ lastAddressId: 4 }));
      model.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
      await expect(
        repository.addAddress(7, input, 10, now),
      ).resolves.toBeNull();
    });
  });

  it('updates the matching address in place and returns it', async () => {
    const saved = { ...input, addressId: 2, createdAt: now };
    model.findOneAndUpdate.mockReturnValue(lean({ addresses: [saved] }));

    await expect(repository.updateAddress(7, 2, input)).resolves.toEqual(saved);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { ...LIVE_7, 'addresses.addressId': 2 },
      {
        $set: {
          'addresses.$.addressType': 1,
          'addresses.$.fullName': 'Jane Doe',
          'addresses.$.email': null,
          'addresses.$.phone': '+8801700000000',
          'addresses.$.districtId': 14,
          'addresses.$.cityId': 6,
          'addresses.$.streetAddress': 'House 12',
          'addresses.$.zipPostalCode': null,
        },
        $unset: {
          'addresses.$.firstName': 1,
          'addresses.$.lastName': 1,
          'addresses.$.area': 1,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
        projection: { addresses: { $elemMatch: { addressId: 2 } } },
      },
    );

    model.findOneAndUpdate.mockReturnValue(lean(null));
    await expect(repository.updateAddress(7, 5, input)).resolves.toBeNull();
  });

  it('deletes an address, reporting whether there was one', async () => {
    model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));
    await expect(repository.deleteAddress(7, 2)).resolves.toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      { ...LIVE_7, 'addresses.addressId': 2 },
      { $pull: { addresses: { addressId: 2 } } },
    );

    model.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
    await expect(repository.deleteAddress(7, 2)).resolves.toBe(false);
  });

  describe('reserveLoginAttempt', () => {
    const returning = (customer: object | null) => {
      const select = vi.fn().mockReturnValue(lean(customer));
      model.findOneAndUpdate.mockReturnValue({ select });
      return select;
    };

    it('counts the attempt in one write, locking at the last one allowed', async () => {
      const customer = { customerId: 7, passwordHash: 'stored-hash' };
      const select = returning(customer);

      await expect(
        repository.reserveLoginAttempt({ email: 'jane@example.com' }, now),
      ).resolves.toEqual({ status: 'reserved', customer });

      const failed = { $ifNull: ['$failedLoginAttempts', 0] };
      const locks = { $gte: [failed, MAX_FAILED_LOGIN_ATTEMPTS - 1] };
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        {
          email: indexed('jane@example.com'),
          $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
        },
        [
          {
            $set: {
              failedLoginAttempts: { $cond: [locks, 0, { $add: [failed, 1] }] },
              lockedUntil: {
                $cond: [
                  locks,
                  new Date(now.getTime() + LOGIN_LOCKOUT_MS),
                  null,
                ],
              },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      );
      expect(select).toHaveBeenCalledWith('+passwordHash');
      expect(model.findOne).not.toHaveBeenCalled();
    });

    it('says until when sign-in stays locked', async () => {
      returning(null);
      const until = new Date(now.getTime() + 60_000);
      model.findOne.mockReturnValue(lean({ lockedUntil: until }));

      await expect(
        repository.reserveLoginAttempt({ customerId: 7 }, now),
      ).resolves.toEqual({ status: 'locked', lockedUntil: until });
      expect(model.findOne).toHaveBeenCalledWith(
        { customerId: 7 },
        { lockedUntil: 1 },
      );

      // The lockout ended in between: try again in a second.
      model.findOne.mockReturnValue(lean({ lockedUntil: now }));
      await expect(
        repository.reserveLoginAttempt({ customerId: 7 }, now),
      ).resolves.toEqual({
        status: 'locked',
        lockedUntil: new Date(now.getTime() + 1000),
      });
    });

    it('says when there is no such customer', async () => {
      returning(null);
      model.findOne.mockReturnValue(lean(null));

      await expect(
        repository.reserveLoginAttempt({ email: 'nobody@example.com' }, now),
      ).resolves.toEqual({ status: 'unknown' });
      expect(model.findOne).toHaveBeenCalledWith(
        { email: indexed('nobody@example.com') },
        { lockedUntil: 1 },
      );
    });
  });

  it('records a password change, raises the token version and clears the lockout', async () => {
    model.findOneAndUpdate.mockReturnValue(lean({ tokenVersion: 3 }));

    await expect(repository.setPassword(7, 'hash', now)).resolves.toBe(3);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      LIVE_7,
      {
        $set: {
          passwordHash: 'hash',
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          // A pending recovery link stops working too.
          passwordRecoveryTokenHash: null,
          passwordRecoveryExpiresAt: null,
        },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after', projection: { tokenVersion: 1 } },
    );

    model.findOneAndUpdate.mockReturnValue(lean(null));
    await expect(repository.setPassword(7, 'hash', now)).resolves.toBeNull();
  });

  describe('updateProfile', () => {
    const profile = { email: 'new@example.com' } as never;

    it('saves the profile in one write', async () => {
      model.findOneAndUpdate.mockReturnValue(lean(null));

      await repository.updateProfile(7, profile, { emailChanged: false });
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        LIVE_7,
        { $set: profile },
        { returnDocument: 'after', runValidators: true },
      );
      expect(model.updateOne).not.toHaveBeenCalled();
    });

    it('drops a pending link and the sign-in count in the same write when the email changes', async () => {
      model.findOneAndUpdate.mockReturnValue(lean(null));

      await repository.updateProfile(7, profile, { emailChanged: true });
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        LIVE_7,
        {
          $set: {
            email: 'new@example.com',
            passwordRecoveryTokenHash: null,
            passwordRecoveryExpiresAt: null,
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        },
        { returnDocument: 'after', runValidators: true },
      );
      expect(model.updateOne).not.toHaveBeenCalled();
    });
  });

  it('signs out every token when an administrator deactivates the account', async () => {
    model.findOneAndUpdate.mockReturnValue(lean(null));
    const options = { returnDocument: 'after', runValidators: true };

    await repository.updateAccount(7, { active: false });
    expect(model.findOneAndUpdate).toHaveBeenLastCalledWith(
      LIVE_7,
      { $set: { active: false }, $inc: { tokenVersion: 1 } },
      options,
    );

    await repository.updateAccount(7, { active: true });
    expect(model.findOneAndUpdate).toHaveBeenLastCalledWith(
      LIVE_7,
      { $set: { active: true } },
      options,
    );
  });

  describe('the last administrator', () => {
    const session = { id: 'session' } as unknown as ClientSession;

    it('writes the roster counter in the transaction', async () => {
      counters.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));

      await repository.lockAdminRoster(session);
      expect(counters.updateOne).toHaveBeenCalledWith(
        { _id: ADMIN_ROSTER_COUNTER },
        { $inc: { seq: 1 } },
        { upsert: true, session },
      );
    });

    it('counts the other active customers who may manage customers', async () => {
      const query = { session: vi.fn() };
      query.session.mockReturnValue(exec(2));
      model.countDocuments.mockReturnValue(query);

      await expect(repository.countOtherActiveAdmins(7, session)).resolves.toBe(
        2,
      );
      expect(model.countDocuments).toHaveBeenCalledWith({
        customerId: { $ne: 7 },
        roles: { $in: ['Administrators'] },
        active: { $ne: false },
      });
      expect(query.session).toHaveBeenCalledWith(session);
    });

    it('changes the account in the transaction', async () => {
      model.findOneAndUpdate.mockReturnValue(lean(null));

      await repository.updateAccount(7, { roles: ['Registered'] }, session);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        LIVE_7,
        { $set: { roles: ['Registered'] } },
        { returnDocument: 'after', runValidators: true, session },
      );
    });
  });

  it('adds a role, and Registered with it, keeping the others', async () => {
    model.updateOne.mockReturnValue(exec({ matchedCount: 1 }));

    await expect(
      repository.addRole('jane@example.com', 'Administrators'),
    ).resolves.toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      { email: indexed('jane@example.com') },
      { $addToSet: { roles: { $each: ['Registered', 'Administrators'] } } },
    );

    model.updateOne.mockReturnValue(exec({ matchedCount: 0 }));
    await expect(
      repository.addRole('nobody@example.com', 'Administrators'),
    ).resolves.toBe(false);
  });

  describe('password recovery', () => {
    const later = new Date(now.getTime() + 3_600_000);
    const projection = { customerId: 1, email: 1, firstName: 1, lastName: 1 };
    const VALID = {
      passwordRecoveryTokenHash: 'hash',
      passwordRecoveryExpiresAt: { $gt: now },
      active: { $ne: false },
    };

    it('stores the token hash for an active customer not asked for lately', async () => {
      const customer = { customerId: 7, email: 'jane@example.com' };
      model.findOneAndUpdate.mockReturnValue(lean(customer));

      await expect(
        repository.startPasswordRecovery(
          { email: 'jane@example.com' },
          'hash',
          later,
          now,
          120_000,
        ),
      ).resolves.toBe(customer);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        {
          email: indexed('jane@example.com'),
          active: { $ne: false },
          $or: [
            { passwordRecoveryRequestedAt: null },
            {
              passwordRecoveryRequestedAt: {
                $lte: new Date(now.getTime() - 120_000),
              },
            },
          ],
        },
        {
          $set: {
            passwordRecoveryTokenHash: 'hash',
            passwordRecoveryExpiresAt: later,
            passwordRecoveryRequestedAt: now,
          },
        },
        { returnDocument: 'after', projection },
      );
    });

    it('finds the customer of an unexpired token', async () => {
      model.findOne.mockReturnValue(lean(null));

      await expect(
        repository.findByPasswordRecoveryToken('hash', now),
      ).resolves.toBeNull();
      expect(model.findOne).toHaveBeenCalledWith(VALID, projection);
    });

    it('sets the password and uses up the token in one write', async () => {
      model.findOneAndUpdate.mockReturnValueOnce(lean({ customerId: 7 }));
      await expect(
        repository.completePasswordRecovery('hash', 'new-hash', now),
      ).resolves.toBe(7);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        VALID,
        {
          $set: {
            passwordHash: 'new-hash',
            passwordChangedAt: now,
            failedLoginAttempts: 0,
            lockedUntil: null,
            passwordRecoveryTokenHash: null,
            passwordRecoveryExpiresAt: null,
          },
          $inc: { tokenVersion: 1 },
        },
        { projection: { customerId: 1 } },
      );

      model.findOneAndUpdate.mockReturnValueOnce(lean(null));
      await expect(
        repository.completePasswordRecovery('hash', 'new-hash', now),
      ).resolves.toBeNull();
    });
  });

  describe('findAdminPage', () => {
    const page = { pageNumber: 2, pageSize: 10 };

    const arrange = () => {
      const limit = vi.fn().mockReturnValue(lean([]));
      const skip = vi.fn().mockReturnValue({ limit });
      const sort = vi.fn().mockReturnValue({ skip });
      model.find.mockReturnValue({ sort });
      model.countDocuments.mockReturnValue(exec(0));
      return { sort, skip, limit };
    };

    it('searches contact details and names, or a customer id, newest first', async () => {
      const { sort, skip, limit } = arrange();

      await repository.findAdminPage(
        { text: '12', role: 'Administrators', active: true },
        page,
      );

      const contains = { $regex: '12', $options: 'i' };
      const filter = {
        $or: [
          { email: contains },
          { firstName: contains },
          { lastName: contains },
          { phone: contains },
          { customerId: 12 },
        ],
        roles: 'Administrators',
        // Customers saved before `active` existed count as active.
        active: { $ne: false },
        // Deleted customers are left out unless asked for.
        deleted: { $ne: true },
      };
      expect(model.find).toHaveBeenCalledWith(filter);
      expect(model.countDocuments).toHaveBeenCalledWith(filter);
      expect(sort).toHaveBeenCalledWith({ customerId: -1 });
      expect(skip).toHaveBeenCalledWith(10);
      expect(limit).toHaveBeenCalledWith(10);
    });

    it('matches the start of the email, from its index, for a search with an @', async () => {
      arrange();

      await repository.findAdminPage({ text: 'Jane.Doe+1@Ex' }, page);
      const filter = {
        email: { $regex: '^jane\\.doe\\+1@ex', $type: 'string', $gt: '' },
        deleted: { $ne: true },
      };
      expect(model.find).toHaveBeenCalledWith(filter);
      expect(model.countDocuments).toHaveBeenCalledWith(filter);

      // A leading @ is part of an email, not its start.
      await repository.findAdminPage({ text: '@example.com' }, page);
      expect(model.find).toHaveBeenLastCalledWith({
        $or: expect.arrayContaining([
          { email: { $regex: '@example\\.com', $options: 'i' } },
        ]) as unknown[],
        deleted: { $ne: true },
      });
    });

    it('escapes the search text, and finds deactivated customers', async () => {
      arrange();

      await repository.findAdminPage({ text: 'a+b', active: false }, page);

      const contains = { $regex: 'a\\+b', $options: 'i' };
      expect(model.find).toHaveBeenCalledWith({
        $or: [
          { email: contains },
          { firstName: contains },
          { lastName: contains },
          { phone: contains },
        ],
        active: false,
        deleted: { $ne: true },
      });
    });

    it('lists only deleted customers when asked', async () => {
      arrange();

      await repository.findAdminPage({ deleted: true }, page);

      expect(model.find).toHaveBeenCalledWith({ deleted: true });
    });
  });

  it('soft-deletes in one write, freeing the email and phone and signing out every token', async () => {
    const session = {} as ClientSession;
    model.findOneAndUpdate.mockReturnValue(lean(null));

    await expect(repository.softDelete(7, now, session)).resolves.toBeNull();

    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      LIVE_7,
      [
        {
          $set: {
            deleted: true,
            deletedAt: now,
            deletedEmail: '$email',
            deletedPhone: '$phone',
            email: null,
            phone: null,
            passwordHash: null,
            passwordRecoveryTokenHash: null,
            passwordRecoveryExpiresAt: null,
            passwordRecoveryRequestedAt: null,
            addresses: { $literal: [] },
            active: false,
            tokenVersion: { $add: [{ $ifNull: ['$tokenVersion', 0] }, 1] },
          },
        },
      ],
      { returnDocument: 'after', session, updatePipeline: true },
    );
  });

  it('starts password recovery for a customer id', async () => {
    model.findOneAndUpdate.mockReturnValue(lean(null));

    await repository.startPasswordRecovery(
      { customerId: 7 },
      'hash',
      now,
      now,
      120_000,
    );

    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 7, active: { $ne: false } }),
      expect.anything(),
      expect.anything(),
    );
  });
});
