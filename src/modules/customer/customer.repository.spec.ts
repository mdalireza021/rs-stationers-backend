import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { CustomerRepository } from './customer.repository.js';
import type { CustomerAddressInput } from './schemas/customer-address.schema.js';
import { Customer } from './schemas/customer.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });

const input: CustomerAddressInput = {
  firstName: 'Jane',
  lastName: 'Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  area: null,
  streetAddress: 'House 12',
  zipPostalCode: null,
};
const now = new Date('2026-12-04T12:00:00Z');
const NOT_FULL = { customerId: 7, 'addresses.9': { $exists: false } };

describe('CustomerRepository', () => {
  const model = {
    find: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    countDocuments: vi.fn(),
  };
  let repository: CustomerRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerRepository,
        { provide: getModelToken(Customer.name), useValue: model },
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
      { customerId: 7, 'addresses.addressId': 2 },
      {
        $set: {
          'addresses.$.firstName': 'Jane',
          'addresses.$.lastName': 'Doe',
          'addresses.$.email': null,
          'addresses.$.phone': '+8801700000000',
          'addresses.$.districtId': 14,
          'addresses.$.cityId': 6,
          'addresses.$.area': null,
          'addresses.$.streetAddress': 'House 12',
          'addresses.$.zipPostalCode': null,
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
      { customerId: 7, 'addresses.addressId': 2 },
      { $pull: { addresses: { addressId: 2 } } },
    );

    model.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
    await expect(repository.deleteAddress(7, 2)).resolves.toBe(false);
  });

  it('records a password change and clears the lockout', async () => {
    model.updateOne.mockReturnValue(exec({ matchedCount: 1 }));

    await expect(repository.setPassword(7, 'hash', now)).resolves.toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      { customerId: 7 },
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
      },
    );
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
          ' Jane@Example.com ',
          'hash',
          later,
          now,
          120_000,
        ),
      ).resolves.toBe(customer);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        {
          email: 'jane@example.com',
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
      const findOne = vi.fn().mockReturnValue(lean(null));
      Object.assign(model, { findOne });

      await expect(
        repository.findByPasswordRecoveryToken('hash', now),
      ).resolves.toBeNull();
      expect(findOne).toHaveBeenCalledWith(VALID, projection);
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
        },
        { projection: { customerId: 1 } },
      );

      model.findOneAndUpdate.mockReturnValueOnce(lean(null));
      await expect(
        repository.completePasswordRecovery('hash', 'new-hash', now),
      ).resolves.toBeNull();
    });

    it('drops a pending link when the profile changes the email', async () => {
      model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));
      model.findOneAndUpdate.mockReturnValue(lean(null));
      const profile = { email: 'new@example.com' } as never;

      await repository.updateProfile(7, profile);
      expect(model.updateOne).toHaveBeenCalledWith(
        {
          customerId: 7,
          email: { $ne: 'new@example.com' },
          passwordRecoveryExpiresAt: { $ne: null },
        },
        {
          $set: {
            passwordRecoveryTokenHash: null,
            passwordRecoveryExpiresAt: null,
          },
        },
      );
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
      };
      expect(model.find).toHaveBeenCalledWith(filter);
      expect(model.countDocuments).toHaveBeenCalledWith(filter);
      expect(sort).toHaveBeenCalledWith({ customerId: -1 });
      expect(skip).toHaveBeenCalledWith(10);
      expect(limit).toHaveBeenCalledWith(10);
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
      });
    });
  });
});
