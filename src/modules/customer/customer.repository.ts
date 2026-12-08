import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type ClientSession,
  type Model,
  mongo,
  type QueryFilter,
} from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { Counter } from '../../database/schemas/counter.schema.js';
import { Permission, rolesWithPermission } from '../security/permissions.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import {
  type CustomerAddress,
  type CustomerAddressInput,
  LEGACY_ADDRESS_FIELDS,
} from './schemas/customer-address.schema.js';
import {
  Customer,
  indexedContact,
  indexedEmailPrefix,
} from './schemas/customer.schema.js';

const DUPLICATE_KEY_ERROR = 11000;

/**
 * The `counters` document that every change able to remove an administrator
 * writes first, in its transaction: two such changes at once conflict, and
 * MongoDB runs the second again after the first commits.
 */
export const ADMIN_ROSTER_COUNTER = 'admin-roster';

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

/** How a sign-in attempt finds a customer. */
export type CustomerKey = { email: string } | { customerId: number };

/** The filter for a customer key; an email goes through its index. */
const keyFilter = (key: CustomerKey): QueryFilter<Customer> =>
  'email' in key
    ? { email: indexedContact(key.email) }
    : { customerId: key.customerId };

/** What reserving a sign-in attempt found. */
export type LoginAttempt =
  | { status: 'reserved'; customer: CustomerWithPassword }
  /** Sign-in is locked after too many wrong passwords. */
  | { status: 'locked'; lockedUntil: Date }
  | { status: 'unknown' };

/**
 * Not deleted by an administrator: only such customers can change. Customers
 * saved before `deleted` existed are not deleted.
 */
const LIVE = { deleted: { $ne: true } } as const;

/** Sign-in is not locked now: never locked, or the lockout has ended. */
const notLockedAt = (now: Date): QueryFilter<Customer> => ({
  $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
});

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

/**
 * A search for the start of an email, like `jane@` or `jane.doe@ex`: one
 * with an @ after its first character.
 */
const looksLikeEmail = (text: string): boolean => text.indexOf('@') > 0;

/** Filters of the admin customer list and export. */
export interface AdminCustomerQuery {
  /**
   * Part of the email, first or last name or phone; or the customer id. One
   * with an @ after its first character matches the start of the email.
   */
  text?: string;
  role?: string;
  active?: boolean;
  /** Deleted customers only; otherwise they are left out. */
  deleted?: boolean;
}

/** A customer as an export reads it. */
export type CustomerExportRow = Pick<
  Customer,
  | 'customerId'
  | 'email'
  | 'firstName'
  | 'lastName'
  | 'phone'
  | 'gender'
  | 'dateOfBirth'
  | 'districtId'
  | 'cityId'
  | 'newsletter'
  | 'roles'
  | 'active'
  | 'deleted'
  | 'deletedAt'
  | 'createdAt'
>;

const CUSTOMER_EXPORT_FIELDS = {
  _id: 0,
  customerId: 1,
  email: 1,
  firstName: 1,
  lastName: 1,
  phone: 1,
  gender: 1,
  dateOfBirth: 1,
  districtId: 1,
  cityId: 1,
  newsletter: 1,
  roles: 1,
  active: 1,
  deleted: 1,
  deletedAt: 1,
  createdAt: 1,
};

/** Account fields an administrator can change. */
export type CustomerAccountChange = Partial<
  Pick<Customer, 'roles' | 'active' | 'failedLoginAttempts' | 'lockedUntil'>
>;

/** Who a customer is, for lists that name them. */
export type CustomerContact = Pick<
  Customer,
  'customerId' | 'email' | 'firstName' | 'lastName' | 'deleted' | 'deletedEmail'
>;

/** Account fields an administrator may set on a new customer. */
export type NewCustomerAccount = Partial<Pick<Customer, 'roles' | 'active'>>;

/**
 * MongoDB access for customers. Returns plain objects, not documents, and
 * never the password hash except from `reserveLoginAttempt`.
 */
@Injectable()
export class CustomerRepository {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Counter.name) private readonly counters: Model<Counter>,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * A customer without a password (null) cannot sign in until they set one
   * with a recovery link. Without `account`, the customer is an active
   * `Registered` one.
   * @throws DuplicateCustomerContactError when the email or phone is taken.
   */
  async create(
    profile: CustomerProfile,
    passwordHash: string | null,
    account: NewCustomerAccount = {},
  ): Promise<Customer> {
    const customerId = await this.ids.next(ID_SEQUENCES.CUSTOMER);
    try {
      const created = await this.customers.create({
        ...profile,
        ...account,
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

  /**
   * Takes one sign-in attempt before the password is checked, in one write:
   * counts it, unless sign-in is locked. The MAX_FAILED_LOGIN_ATTEMPTS-th
   * attempt in a row locks sign-in for LOGIN_LOCKOUT_MS at once and starts
   * counting again, so requests sent together can never check more
   * passwords than that. A correct password then lifts the count and the
   * lockout (`resetFailedLogins`, or the write that follows it).
   * @returns the customer with the password hash when the attempt was
   *   taken, when sign-in stays locked, or that there is no such customer.
   */
  async reserveLoginAttempt(
    key: CustomerKey,
    now: Date,
  ): Promise<LoginAttempt> {
    const failed = { $ifNull: ['$failedLoginAttempts', 0] };
    const locks = { $gte: [failed, MAX_FAILED_LOGIN_ATTEMPTS - 1] };
    const customer = await this.customers
      .findOneAndUpdate(
        { ...keyFilter(key), ...notLockedAt(now) },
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
      )
      .select('+passwordHash')
      .lean<CustomerWithPassword>()
      .exec();
    if (customer) return { status: 'reserved', customer };

    const locked = await this.customers
      .findOne(keyFilter(key), { lockedUntil: 1 })
      .lean<Pick<Customer, 'lockedUntil'>>()
      .exec();
    if (!locked) return { status: 'unknown' };
    // The lockout may have ended in between: try again in a second.
    const lockedUntil =
      locked.lockedUntil && locked.lockedUntil > now
        ? locked.lockedUntil
        : new Date(now.getTime() + 1000);
    return { status: 'locked', lockedUntil };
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
   * Replaces the customer's profile, in one write, and returns the stored
   * customer, or null when there is no such customer. With `emailChanged`
   * (the caller checked the password for it), the same write drops a pending
   * recovery link, which went to the old address, and lifts the sign-in
   * count the password check took.
   * @throws DuplicateCustomerContactError when the email or phone is taken.
   */
  async updateProfile(
    customerId: number,
    profile: CustomerProfile,
    { emailChanged }: { emailChanged: boolean },
  ): Promise<Customer | null> {
    const set = emailChanged
      ? {
          ...profile,
          ...NO_PASSWORD_RECOVERY,
          failedLoginAttempts: 0,
          lockedUntil: null,
        }
      : profile;
    try {
      return await this.customers
        .findOneAndUpdate(
          { customerId, ...LIVE },
          { $set: set },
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
        [field]: indexedContact(value),
        ...(exceptCustomerId === undefined
          ? {}
          : { customerId: { $ne: exceptCustomerId } }),
      });
      if (taken) return field;
    }
    return null;
  }

  /**
   * Replaces the password, records when, raises the token version (every
   * token signed before is rejected) and clears any sign-in lockout.
   * @returns the new token version, for the token of the device that made
   *   the change; null when there is no such customer, or it was deleted.
   */
  async setPassword(
    customerId: number,
    passwordHash: string,
    changedAt: Date,
  ): Promise<number | null> {
    const customer = await this.customers
      .findOneAndUpdate(
        { customerId, ...LIVE },
        {
          $set: {
            passwordHash,
            passwordChangedAt: changedAt,
            failedLoginAttempts: 0,
            lockedUntil: null,
            ...NO_PASSWORD_RECOVERY,
          },
          $inc: { tokenVersion: 1 },
        },
        { returnDocument: 'after', projection: { tokenVersion: 1 } },
      )
      .lean<Pick<Customer, 'tokenVersion'>>()
      .exec();
    return customer ? (customer.tokenVersion ?? 0) : null;
  }

  /**
   * Starts password recovery for the active customer with this (normalized)
   * email or id: stores the token's hash and when it expires, replacing any
   * earlier one. Null when there is no such customer, or when recovery was
   * asked for less than `cooldownMs` ago (so the inbox is not flooded).
   */
  startPasswordRecovery(
    key: CustomerKey,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
    cooldownMs: number,
  ): Promise<PasswordRecoveryCustomer | null> {
    return this.customers
      .findOneAndUpdate(
        {
          ...keyFilter(key),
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
   * same write, so it works once. As `setPassword`, it raises the token
   * version, signing out every earlier token, and clears any lockout.
   * Returns the customer id, or null when the token is unknown, expired or
   * already used.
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
          $inc: { tokenVersion: 1 },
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
    makeDefault = false,
  ): Promise<CustomerAddress | null> {
    const notFull = {
      customerId,
      ...LIVE,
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
      .updateOne(notFull, {
        $push: { addresses: address },
        ...(makeDefault
          ? { $set: { defaultAddressId: address.addressId } }
          : {}),
      })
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
    makeDefault = false,
  ): Promise<CustomerAddress | null> {
    const set: Record<string, unknown> = Object.fromEntries(
      Object.entries(input).map(([key, value]) => [
        `addresses.$.${key}`,
        value,
      ]),
    );
    if (makeDefault) set.defaultAddressId = addressId;
    const unset = Object.fromEntries(
      LEGACY_ADDRESS_FIELDS.map((key) => [`addresses.$.${key}`, 1 as const]),
    );
    const updated = await this.customers
      .findOneAndUpdate(
        { customerId, ...LIVE, 'addresses.addressId': addressId },
        { $set: set, $unset: unset },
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
        { customerId, ...LIVE, 'addresses.addressId': addressId },
        { $pull: { addresses: { addressId } } },
      )
      .exec();
    return result.modifiedCount > 0;
  }

  /**
   * How many customers have the district or the city in their profile or
   * their address book. Scans the collection: for rare admin deletes only.
   */
  countUsingPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    const field = 'districtId' in place ? 'districtId' : 'cityId';
    const id = 'districtId' in place ? place.districtId : place.cityId;
    return this.customers
      .countDocuments({
        $or: [{ [field]: id }, { [`addresses.${field}`]: id }],
      })
      .exec();
  }

  /** Who these customers are, for lists that name them. */
  findContacts(customerIds: readonly number[]): Promise<CustomerContact[]> {
    if (customerIds.length === 0) return Promise.resolve([]);
    return this.customers
      .find(
        { customerId: { $in: [...new Set(customerIds)] } },
        {
          customerId: 1,
          email: 1,
          firstName: 1,
          lastName: 1,
          deleted: 1,
          deletedEmail: 1,
        },
      )
      .lean<CustomerContact[]>()
      .exec();
  }

  /** The ids of the customers whose email starts with `prefix`, any case. */
  async findIdsByEmailPrefix(prefix: string): Promise<number[]> {
    const found = await this.customers
      .find({ email: indexedEmailPrefix(prefix) }, { _id: 0, customerId: 1 })
      .lean<Pick<Customer, 'customerId'>[]>()
      .exec();
    return found.map((customer) => customer.customerId);
  }

  /** A page of customers for the admin list, newest first. */
  async findAdminPage(
    query: AdminCustomerQuery,
    page: PageRequest,
  ): Promise<Page<Customer>> {
    const filter = adminFilter(query);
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
   * Up to `limit` customers that pass the filters, newest first, for an
   * export: without passwords, tokens or addresses.
   */
  findAdminExport(
    query: AdminCustomerQuery,
    limit: number,
  ): Promise<CustomerExportRow[]> {
    return this.customers
      .find(adminFilter(query))
      .select(CUSTOMER_EXPORT_FIELDS)
      .sort({ customerId: -1 })
      .limit(limit)
      .lean<CustomerExportRow[]>()
      .exec();
  }

  /**
   * Changes account fields an administrator manages and returns the stored
   * customer, or null when there is no such customer or it was deleted.
   * Deactivating also raises the token version, so every token stays
   * rejected after the account is activated again.
   */
  updateAccount(
    customerId: number,
    change: CustomerAccountChange,
    session?: ClientSession,
  ): Promise<Customer | null> {
    return this.customers
      .findOneAndUpdate(
        { customerId, ...LIVE },
        {
          $set: change,
          ...(change.active === false ? { $inc: { tokenVersion: 1 } } : {}),
        },
        { returnDocument: 'after', runValidators: true, session },
      )
      .lean<Customer>()
      .exec();
  }

  /**
   * Deletes the account the way nopCommerce does, keeping the record for its
   * orders, in one write: moves the email and phone to `deletedEmail` and
   * `deletedPhone` (so a new account may use them), drops the password, any
   * recovery link and the address book, deactivates the account and raises
   * the token version, which signs out every token. Returns the deleted
   * customer, or null when there is no such customer or it was deleted
   * already.
   */
  softDelete(
    customerId: number,
    now: Date,
    session?: ClientSession,
  ): Promise<Customer | null> {
    return this.customers
      .findOneAndUpdate(
        { customerId, ...LIVE },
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
              ...NO_PASSWORD_RECOVERY,
              passwordRecoveryRequestedAt: null,
              addresses: { $literal: [] },
              active: false,
              tokenVersion: { $add: [{ $ifNull: ['$tokenVersion', 0] }, 1] },
            },
          },
        ],
        { returnDocument: 'after', session, updatePipeline: true },
      )
      .lean<Customer>()
      .exec();
  }

  /**
   * Writes the admin roster counter in the transaction of `session`, before
   * it reads the administrators (see `ADMIN_ROSTER_COUNTER`).
   */
  async lockAdminRoster(session: ClientSession): Promise<void> {
    await this.counters
      .updateOne(
        { _id: ADMIN_ROSTER_COUNTER },
        { $inc: { seq: 1 } },
        { upsert: true, session },
      )
      .exec();
  }

  /**
   * Active customers other than `customerId` whose roles let them manage
   * customers, so they could give the role back.
   */
  countOtherActiveAdmins(
    customerId: number,
    session?: ClientSession,
  ): Promise<number> {
    return this.customers
      .countDocuments({
        customerId: { $ne: customerId },
        roles: { $in: rolesWithPermission(Permission.ManageCustomers) },
        // Customers saved before `active` existed are active.
        active: { $ne: false },
      })
      .session(session ?? null)
      .exec();
  }

  /**
   * Gives the customer with this (normalized) email a role, keeping the ones
   * they have, and `Registered`, which customers saved before roles existed
   * had without storing it. Returns false when there is no such customer.
   */
  async addRole(email: string, role: string): Promise<boolean> {
    const result = await this.customers
      .updateOne(
        { email: indexedContact(email) },
        { $addToSet: { roles: { $each: ['Registered', role] } } },
      )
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

/** The filters of the admin customer list and export. */
function adminFilter(query: AdminCustomerQuery): QueryFilter<Customer> {
  const filter: QueryFilter<Customer> = {};
  if (query.text && looksLikeEmail(query.text)) {
    filter.email = indexedEmailPrefix(query.text);
  } else if (query.text) {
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
  filter.deleted = query.deleted ? true : { $ne: true };
  return filter;
}
