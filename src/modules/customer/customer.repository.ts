import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, mongo, type QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from './schemas/customer-address.schema.js';
import { Customer } from './schemas/customer.schema.js';

const DUPLICATE_KEY_ERROR = 11000;

/** The contact details that must be unique across customers. */
export type CustomerContactField = 'email' | 'phone';

/** Another customer already uses this email or phone. */
export class DuplicateCustomerContactError extends Error {
  constructor(readonly field: CustomerContactField) {
    super(`A customer with this ${field} already exists`);
  }
}

/** Wrong passwords allowed before sign-in is locked. */
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
/** How long sign-in stays locked after too many wrong passwords. */
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

/** A customer with the password hash loaded, for checking a sign-in. */
export type CustomerWithPassword = Customer & { passwordHash: string | null };

/** What a password recovery email needs to know about the customer. */
export type PasswordRecoveryCustomer = Pick<
  Customer,
  'customerId' | 'email' | 'firstName' | 'lastName'
>;

const PASSWORD_RECOVERY_PROJECTION = {
  customerId: 1,
  email: 1,
  firstName: 1,
  lastName: 1,
} as const;

/** Clears a pending password recovery token. */
const NO_PASSWORD_RECOVERY = {
  passwordRecoveryTokenHash: null,
  passwordRecoveryExpiresAt: null,
} as const;

/** An active customer's recovery token with this hash, not yet expired. */
const validRecoveryToken = (
  tokenHash: string,
  now: Date,
): QueryFilter<Customer> => ({
  passwordRecoveryTokenHash: tokenHash,
  passwordRecoveryExpiresAt: { $gt: now },
  active: { $ne: false },
});

/** Filters of the admin customer list. */
export interface AdminCustomerQuery {
  /** Part of the email, first or last name or phone; or the customer id. */
  text?: string;
  role?: string;
  active?: boolean;
}

/** Account fields an administrator can change. */
export type CustomerAccountChange = Partial<
  Pick<Customer, 'roles' | 'active' | 'failedLoginAttempts' | 'lockedUntil'>
>;

/**
 * MongoDB access for customers. Returns plain objects, not documents, and
 * never the password hash except from `findForLogin`.
 */
@Injectable()
export class CustomerRepository {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    private readonly ids: IdSequenceService,
  ) {}

  /** @throws DuplicateCustomerContactError when the email or phone is taken. */
  async create(
    profile: CustomerProfile,
    passwordHash: string,
  ): Promise<Customer> {
    const customerId = await this.ids.next(ID_SEQUENCES.CUSTOMER);
    try {
      const created = await this.customers.create({
        ...profile,
        customerId,
        passwordHash,
      });
      // `select: false` only applies to queries; drop the hash here too.
      const customer: Customer = created.toObject();
      delete customer.passwordHash;
      return customer;
    } catch (error) {
      throw this.toDuplicateError(error) ?? error;
    }
  }

  /** The customer with this (normalized) email, including the password hash. */
  findForLogin(email: string): Promise<CustomerWithPassword | null> {
    return this.customers
      .findOne({ email })
      .select('+passwordHash')
      .lean<CustomerWithPassword>()
      .exec();
  }

  /**
   * Counts a wrong password. On the MAX_FAILED_LOGIN_ATTEMPTS-th, locks
   * sign-in for LOGIN_LOCKOUT_MS and starts counting again.
   */
  async recordFailedLogin(customerId: number, now: Date): Promise<void> {
    const updated = await this.customers
      .findOneAndUpdate(
        { customerId },
        { $inc: { failedLoginAttempts: 1 } },
        { returnDocument: 'after', projection: { failedLoginAttempts: 1 } },
      )
      .lean<Pick<Customer, 'failedLoginAttempts'>>()
      .exec();

    if (updated && updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      await this.customers
        .updateOne(
          { customerId },
          {
            $set: {
              failedLoginAttempts: 0,
              lockedUntil: new Date(now.getTime() + LOGIN_LOCKOUT_MS),
            },
          },
        )
        .exec();
    }
  }

  /** Clears the wrong-password count and any lockout after a sign-in. */
  async resetFailedLogins(customerId: number): Promise<void> {
    await this.customers
      .updateOne(
        { customerId },
        { $set: { failedLoginAttempts: 0, lockedUntil: null } },
      )
      .exec();
  }

  findByCustomerId(customerId: number): Promise<Customer | null> {
    return this.customers.findOne({ customerId }).lean<Customer>().exec();
  }

  /**
   * Replaces the customer's profile and returns the stored customer, or null
   * when there is no such customer.
   * @throws DuplicateCustomerContactError when the email or phone is taken.
   */
  async updateProfile(
    customerId: number,
    profile: CustomerProfile,
  ): Promise<Customer | null> {
    // A recovery link went to the old address: it must not outlive a change.
    await this.customers
      .updateOne(
        {
          customerId,
          email: { $ne: profile.email },
          passwordRecoveryExpiresAt: { $ne: null },
        },
        { $set: NO_PASSWORD_RECOVERY },
      )
      .exec();
    try {
      return await this.customers
        .findOneAndUpdate(
          { customerId },
          { $set: profile },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<Customer>()
        .exec();
    } catch (error) {
      throw this.toDuplicateError(error) ?? error;
    }
  }

  /**
   * The first of `email` / `phone` (non-empty values only) that another
   * customer already uses, or null. The unique indexes are the final guard
   * against races; this gives a clear error in the common case.
   */
  async findTakenContactField(
    profile: Pick<CustomerProfile, CustomerContactField>,
    exceptCustomerId?: number,
  ): Promise<CustomerContactField | null> {
    for (const field of ['email', 'phone'] as const) {
      const value = profile[field];
      if (!value) continue;

      const taken = await this.customers.exists({
        [field]: value,
        ...(exceptCustomerId === undefined
          ? {}
          : { customerId: { $ne: exceptCustomerId } }),
      });
      if (taken) return field;
    }
    return null;
  }

  /** The customer with the password hash, to check the current password. */
  findWithPassword(customerId: number): Promise<CustomerWithPassword | null> {
    return this.customers
      .findOne({ customerId })
      .select('+passwordHash')
      .lean<CustomerWithPassword>()
      .exec();
  }

  /**
   * Replaces the password, records when (tokens issued before then are
   * rejected) and clears any sign-in lockout. Returns false when there is no
   * such customer.
   */
  async setPassword(
    customerId: number,
    passwordHash: string,
    changedAt: Date,
  ): Promise<boolean> {
    const result = await this.customers
      .updateOne(
        { customerId },
        {
          $set: {
            passwordHash,
            passwordChangedAt: changedAt,
            failedLoginAttempts: 0,
            lockedUntil: null,
            ...NO_PASSWORD_RECOVERY,
          },
        },
      )
      .exec();
    return result.matchedCount > 0;
  }

  /**
   * Starts password recovery for the active customer with this email:
   * stores the token's hash and when it expires, replacing any earlier one.
   * Null when there is no such customer, or when recovery was asked for
   * less than `cooldownMs` ago (so the inbox is not flooded).
   */
  startPasswordRecovery(
    email: string,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
    cooldownMs: number,
  ): Promise<PasswordRecoveryCustomer | null> {
    return this.customers
      .findOneAndUpdate(
        {
          email: email.trim().toLowerCase(),
          active: { $ne: false },
          $or: [
            { passwordRecoveryRequestedAt: null },
            {
              passwordRecoveryRequestedAt: {
                $lte: new Date(now.getTime() - cooldownMs),
              },
            },
          ],
        },
        {
          $set: {
            passwordRecoveryTokenHash: tokenHash,
            passwordRecoveryExpiresAt: expiresAt,
            passwordRecoveryRequestedAt: now,
          },
        },
        { returnDocument: 'after', projection: PASSWORD_RECOVERY_PROJECTION },
      )
      .lean<PasswordRecoveryCustomer>()
      .exec();
  }

  /** The active customer whose unexpired recovery token has this hash. */
  findByPasswordRecoveryToken(
    tokenHash: string,
    now: Date,
  ): Promise<PasswordRecoveryCustomer | null> {
    return this.customers
      .findOne(validRecoveryToken(tokenHash, now), PASSWORD_RECOVERY_PROJECTION)
      .lean<PasswordRecoveryCustomer>()
      .exec();
  }

  /**
   * Sets the new password with the recovery token, which is used up in the
   * same write, so it works once. As `setPassword`, it signs out every
   * earlier token and clears any lockout. Returns the customer id, or null
   * when the token is unknown, expired or already used.
   */
  async completePasswordRecovery(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<number | null> {
    const customer = await this.customers
      .findOneAndUpdate(
        validRecoveryToken(tokenHash, now),
        {
          $set: {
            passwordHash,
            passwordChangedAt: now,
            failedLoginAttempts: 0,
            lockedUntil: null,
            ...NO_PASSWORD_RECOVERY,
          },
        },
        { projection: { customerId: 1 } },
      )
      .lean<Pick<Customer, 'customerId'>>()
      .exec();
    return customer?.customerId ?? null;
  }

  /**
   * Adds an address under the customer's next address id. Returns null when
   * the address book already holds `maxAddresses` (or the customer is gone).
   * Two steps, each guarded by the limit, so concurrent adds never exceed it;
   * an id taken by an add that then lost the race is simply skipped.
   */
  async addAddress(
    customerId: number,
    input: CustomerAddressInput,
    maxAddresses: number,
    now: Date,
  ): Promise<CustomerAddress | null> {
    const notFull = {
      customerId,
      [`addresses.${maxAddresses - 1}`]: { $exists: false },
    };
    const counted = await this.customers
      .findOneAndUpdate(
        notFull,
        { $inc: { lastAddressId: 1 } },
        { returnDocument: 'after', projection: { lastAddressId: 1 } },
      )
      .lean<Pick<Customer, 'lastAddressId'>>()
      .exec();
    if (!counted?.lastAddressId) return null;

    const address: CustomerAddress = {
      ...input,
      addressId: counted.lastAddressId,
      createdAt: now,
    };
    const pushed = await this.customers
      .updateOne(notFull, { $push: { addresses: address } })
      .exec();
    return pushed.modifiedCount > 0 ? address : null;
  }

  /**
   * Replaces what the customer entered for an address, keeping its id and
   * creation date. Returns the saved address, or null when there is none.
   */
  async updateAddress(
    customerId: number,
    addressId: number,
    input: CustomerAddressInput,
  ): Promise<CustomerAddress | null> {
    const set = Object.fromEntries(
      Object.entries(input).map(([key, value]) => [
        `addresses.$.${key}`,
        value,
      ]),
    );
    const updated = await this.customers
      .findOneAndUpdate(
        { customerId, 'addresses.addressId': addressId },
        { $set: set },
        {
          returnDocument: 'after',
          runValidators: true,
          projection: { addresses: { $elemMatch: { addressId } } },
        },
      )
      .lean<Pick<Customer, 'addresses'>>()
      .exec();
    return updated?.addresses?.[0] ?? null;
  }

  /** Removes an address. Returns false when there is no such address. */
  async deleteAddress(customerId: number, addressId: number): Promise<boolean> {
    const result = await this.customers
      .updateOne(
        { customerId, 'addresses.addressId': addressId },
        { $pull: { addresses: { addressId } } },
      )
      .exec();
    return result.modifiedCount > 0;
  }

  /** A page of customers for the admin list, newest first. */
  async findAdminPage(
    query: AdminCustomerQuery,
    page: PageRequest,
  ): Promise<Page<Customer>> {
    const filter: QueryFilter<Customer> = {};
    if (query.text) {
      const contains = { $regex: escapeRegex(query.text), $options: 'i' };
      filter.$or = [
        { email: contains },
        { firstName: contains },
        { lastName: contains },
        { phone: contains },
        ...(/^\d{1,10}$/.test(query.text)
          ? [{ customerId: Number(query.text) }]
          : []),
      ];
    }
    if (query.role !== undefined) filter.roles = query.role;
    // Customers saved before `active` existed are active.
    if (query.active !== undefined) {
      filter.active = query.active ? { $ne: false } : false;
    }

    const [items, totalCount] = await Promise.all([
      this.customers
        .find(filter)
        .sort({ customerId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<Customer[]>()
        .exec(),
      this.customers.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  /**
   * Changes account fields an administrator manages and returns the stored
   * customer, or null when there is no such customer.
   */
  updateAccount(
    customerId: number,
    change: CustomerAccountChange,
  ): Promise<Customer | null> {
    return this.customers
      .findOneAndUpdate(
        { customerId },
        { $set: change },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<Customer>()
      .exec();
  }

  /**
   * Gives the customer with this (normalized) email a role, keeping the ones
   * they have. Returns false when there is no such customer.
   */
  async addRole(email: string, role: string): Promise<boolean> {
    const result = await this.customers
      .updateOne({ email }, { $addToSet: { roles: role } })
      .exec();
    return result.matchedCount > 0;
  }

  private toDuplicateError(
    error: unknown,
  ): DuplicateCustomerContactError | null {
    if (
      !(error instanceof mongo.MongoServerError) ||
      error.code !== DUPLICATE_KEY_ERROR
    ) {
      return null;
    }
    const keys = Object.keys(
      (error.keyPattern as Record<string, unknown> | undefined) ?? {},
    );
    if (keys.includes('email'))
      return new DuplicateCustomerContactError('email');
    if (keys.includes('phone'))
      return new DuplicateCustomerContactError('phone');
    return null;
  }
}
