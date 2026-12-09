import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  arrayOverlaps,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  ilike,
  inArray,
  isNull,
  like,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import {
  containsPattern,
  prefixPattern,
} from '../../common/utils/like.util.js';
import { omit } from '../../common/utils/omit.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { counters } from '../../database/schema/counters.js';
import { customers } from '../../database/schema/customer.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { Permission, rolesWithPermission } from '../security/permissions.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import {
  type CustomerAddress,
  type CustomerAddressInput,
  LEGACY_ADDRESS_FIELDS,
} from './schemas/customer-address.schema.js';
import type { Customer } from './schemas/customer.schema.js';

/**
 * The `counters` row that every change able to remove an administrator
 * writes first, in its transaction: two such changes at once take turns (the
 * second waits for the first to commit, then reads the new roster).
 */
export const ADMIN_ROSTER_COUNTER = 'admin-roster';

/** Names of the partial unique indexes on the contact details. */
export const CUSTOMER_EMAIL_UNIQUE = 'customers_email_uq';
export const CUSTOMER_PHONE_UNIQUE = 'customers_phone_uq';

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

/** The columns every read returns: all but the two secrets. */
const COLUMNS = omit(
  getTableColumns(customers),
  'passwordHash',
  'passwordRecoveryTokenHash',
);

/** A row as the domain code sees it: address dates are real dates. */
type CustomerRow = Omit<typeof customers.$inferSelect, 'addresses'> & {
  addresses: (Omit<CustomerAddress, 'createdAt'> & {
    createdAt: string | Date;
  })[];
};

/** JSONB keeps dates as text; hands the domain code `Date`s again. */
function toCustomer<T extends Partial<CustomerRow>>(row: T): T {
  if (!row.addresses) return row;
  return {
    ...row,
    addresses: row.addresses.map((address) => ({
      ...address,
      createdAt: new Date(address.createdAt),
    })),
  };
}

/** The filter for a customer key; an email goes through its partial index. */
const keyFilter = (key: CustomerKey): SQL | undefined =>
  'email' in key
    ? and(eq(customers.email, key.email), gt(customers.email, ''))
    : eq(customers.customerId, key.customerId);

/** Not deleted by an administrator: only such customers can change. */
const LIVE = eq(customers.deleted, false);

/** Sign-in is not locked now: never locked, or the lockout has ended. */
const notLockedAt = (now: Date) =>
  or(isNull(customers.lockedUntil), lte(customers.lockedUntil, now));

/** What a password recovery email needs to know about the customer. */
export type PasswordRecoveryCustomer = Pick<
  Customer,
  'customerId' | 'email' | 'firstName' | 'lastName'
>;

const PASSWORD_RECOVERY_COLUMNS = {
  customerId: customers.customerId,
  email: customers.email,
  firstName: customers.firstName,
  lastName: customers.lastName,
};

/** Clears a pending password recovery token. */
const NO_PASSWORD_RECOVERY = {
  passwordRecoveryTokenHash: null,
  passwordRecoveryExpiresAt: null,
} as const;

/** An active customer's recovery token with this hash, not yet expired. */
const validRecoveryToken = (tokenHash: string, now: Date) =>
  and(
    eq(customers.passwordRecoveryTokenHash, tokenHash),
    gt(customers.passwordRecoveryExpiresAt, now),
    eq(customers.active, true),
  );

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

const CUSTOMER_EXPORT_COLUMNS = {
  customerId: customers.customerId,
  email: customers.email,
  firstName: customers.firstName,
  lastName: customers.lastName,
  phone: customers.phone,
  gender: customers.gender,
  dateOfBirth: customers.dateOfBirth,
  districtId: customers.districtId,
  cityId: customers.cityId,
  newsletter: customers.newsletter,
  roles: customers.roles,
  active: customers.active,
  deleted: customers.deleted,
  deletedAt: customers.deletedAt,
  createdAt: customers.createdAt,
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

/** Emails are stored lower case and phone numbers trimmed, as they were. */
const normalized = (profile: CustomerProfile): CustomerProfile => ({
  ...profile,
  email: profile.email === null ? null : profile.email.trim().toLowerCase(),
  phone: profile.phone === null ? null : profile.phone.trim(),
});

/** An address as JSON: no undefined fields, dates as ISO text. */
const addressJson = (value: object): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v instanceof Date ? v.toISOString() : v,
  );

/**
 * PostgreSQL access for customers. Returns plain objects, and never the
 * password hash except from `reserveLoginAttempt`.
 */
@Injectable()
export class CustomerRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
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
      const [created] = await this.db
        .insert(customers)
        .values({
          ...normalized(profile),
          ...account,
          customerId,
          passwordHash,
        })
        .returning(COLUMNS);
      return toCustomer(created);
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
    const locks = sql`${customers.failedLoginAttempts} >= ${MAX_FAILED_LOGIN_ATTEMPTS - 1}`;
    const [customer] = await this.db
      .update(customers)
      .set({
        failedLoginAttempts: sql`case when ${locks} then 0 else ${customers.failedLoginAttempts} + 1 end`,
        lockedUntil: sql`case when ${locks} then ${new Date(now.getTime() + LOGIN_LOCKOUT_MS)}::timestamptz else null end`,
      })
      .where(and(keyFilter(key), notLockedAt(now)))
      .returning({ ...COLUMNS, passwordHash: customers.passwordHash });
    if (customer) {
      return { status: 'reserved', customer: toCustomer(customer) };
    }

    const [locked] = await this.db
      .select({ lockedUntil: customers.lockedUntil })
      .from(customers)
      .where(keyFilter(key));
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
    await this.db
      .update(customers)
      .set({ failedLoginAttempts: 0, lockedUntil: null })
      .where(eq(customers.customerId, customerId));
  }

  async findByCustomerId(customerId: number): Promise<Customer | null> {
    const [customer] = await this.db
      .select(COLUMNS)
      .from(customers)
      .where(eq(customers.customerId, customerId));
    return customer ? toCustomer(customer) : null;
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
    const values = normalized(profile);
    const set = emailChanged
      ? {
          ...values,
          ...NO_PASSWORD_RECOVERY,
          failedLoginAttempts: 0,
          lockedUntil: null,
        }
      : values;
    try {
      const [updated] = await this.db
        .update(customers)
        .set(set)
        .where(and(eq(customers.customerId, customerId), LIVE))
        .returning(COLUMNS);
      return updated ? toCustomer(updated) : null;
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
      const column = customers[field];
      const stored =
        field === 'email' ? value.trim().toLowerCase() : value.trim();
      const [taken] = await this.db
        .select({ id: customers.customerId })
        .from(customers)
        .where(
          and(
            eq(column, stored),
            gt(column, ''),
            exceptCustomerId === undefined
              ? undefined
              : ne(customers.customerId, exceptCustomerId),
          ),
        )
        .limit(1);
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
    const [customer] = await this.db
      .update(customers)
      .set({
        passwordHash,
        passwordChangedAt: changedAt,
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...NO_PASSWORD_RECOVERY,
        tokenVersion: sql`${customers.tokenVersion} + 1`,
      })
      .where(and(eq(customers.customerId, customerId), LIVE))
      .returning({ tokenVersion: customers.tokenVersion });
    return customer ? customer.tokenVersion : null;
  }

  /**
   * Starts password recovery for the active customer with this (normalized)
   * email or id: stores the token's hash and when it expires, replacing any
   * earlier one. Null when there is no such customer, or when recovery was
   * asked for less than `cooldownMs` ago (so the inbox is not flooded).
   */
  async startPasswordRecovery(
    key: CustomerKey,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
    cooldownMs: number,
  ): Promise<PasswordRecoveryCustomer | null> {
    const [customer] = await this.db
      .update(customers)
      .set({
        passwordRecoveryTokenHash: tokenHash,
        passwordRecoveryExpiresAt: expiresAt,
        passwordRecoveryRequestedAt: now,
      })
      .where(
        and(
          keyFilter(key),
          eq(customers.active, true),
          or(
            isNull(customers.passwordRecoveryRequestedAt),
            lte(
              customers.passwordRecoveryRequestedAt,
              new Date(now.getTime() - cooldownMs),
            ),
          ),
        ),
      )
      .returning(PASSWORD_RECOVERY_COLUMNS);
    return customer ?? null;
  }

  /** The active customer whose unexpired recovery token has this hash. */
  async findByPasswordRecoveryToken(
    tokenHash: string,
    now: Date,
  ): Promise<PasswordRecoveryCustomer | null> {
    const [customer] = await this.db
      .select(PASSWORD_RECOVERY_COLUMNS)
      .from(customers)
      .where(validRecoveryToken(tokenHash, now));
    return customer ?? null;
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
    const [customer] = await this.db
      .update(customers)
      .set({
        passwordHash,
        passwordChangedAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...NO_PASSWORD_RECOVERY,
        tokenVersion: sql`${customers.tokenVersion} + 1`,
      })
      .where(validRecoveryToken(tokenHash, now))
      .returning({ customerId: customers.customerId });
    return customer?.customerId ?? null;
  }

  /**
   * Adds an address under the customer's next address id. Returns null when
   * the address book already holds `maxAddresses` (or the customer is gone).
   * One guarded statement, so concurrent adds never exceed the limit.
   */
  async addAddress(
    customerId: number,
    input: CustomerAddressInput,
    maxAddresses: number,
    now: Date,
    makeDefault = false,
  ): Promise<CustomerAddress | null> {
    const address = addressJson({ ...input, createdAt: now });
    const [updated] = await this.db
      .update(customers)
      .set({
        lastAddressId: sql`${customers.lastAddressId} + 1`,
        addresses: sql`${customers.addresses} || jsonb_build_array(${address}::jsonb || jsonb_build_object('addressId', ${customers.lastAddressId} + 1))`,
        ...(makeDefault
          ? { defaultAddressId: sql`${customers.lastAddressId} + 1` }
          : {}),
      })
      .where(
        and(
          eq(customers.customerId, customerId),
          LIVE,
          sql`jsonb_array_length(${customers.addresses}) < ${maxAddresses}`,
        ),
      )
      .returning({ lastAddressId: customers.lastAddressId });
    if (!updated) return null;
    return {
      ...input,
      addressId: updated.lastAddressId,
      createdAt: now,
    };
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
    const legacy = sql.raw(
      `array[${LEGACY_ADDRESS_FIELDS.map((f) => `'${f}'`).join(',')}]`,
    );
    const [updated] = await this.db
      .update(customers)
      .set({
        addresses: sql`(
          select jsonb_agg(
            case when (e->>'addressId')::int = ${addressId}
              then ((e - ${legacy}) || ${addressJson(input)}::jsonb)
              else e end
            order by ord)
          from jsonb_array_elements(${customers.addresses}) with ordinality as t(e, ord)
        )`,
        ...(makeDefault ? { defaultAddressId: addressId } : {}),
      })
      .where(
        and(
          eq(customers.customerId, customerId),
          LIVE,
          sql`${customers.addresses} @> ${JSON.stringify([{ addressId }])}::jsonb`,
        ),
      )
      .returning({ addresses: customers.addresses });
    const saved = updated?.addresses.find((a) => a.addressId === addressId);
    return saved ? { ...saved, createdAt: new Date(saved.createdAt) } : null;
  }

  /** Removes an address. Returns false when there is no such address. */
  async deleteAddress(customerId: number, addressId: number): Promise<boolean> {
    const deleted = await this.db
      .update(customers)
      .set({
        addresses: sql`coalesce((
          select jsonb_agg(e order by ord)
          from jsonb_array_elements(${customers.addresses}) with ordinality as t(e, ord)
          where (e->>'addressId')::int <> ${addressId}
        ), '[]'::jsonb)`,
      })
      .where(
        and(
          eq(customers.customerId, customerId),
          LIVE,
          sql`${customers.addresses} @> ${JSON.stringify([{ addressId }])}::jsonb`,
        ),
      )
      .returning({ id: customers.customerId });
    return deleted.length > 0;
  }

  /**
   * How many customers have the district or the city in their profile or
   * their address book. Scans the table: for rare admin deletes only.
   */
  async countUsingPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    const field = 'districtId' in place ? 'districtId' : 'cityId';
    const id = 'districtId' in place ? place.districtId : place.cityId;
    const [total] = await this.db
      .select({ value: count() })
      .from(customers)
      .where(
        or(
          eq(customers[field], id),
          sql`${customers.addresses} @> ${JSON.stringify([{ [field]: id }])}::jsonb`,
        ),
      );
    return total.value;
  }

  /** Who these customers are, for lists that name them. */
  async findContacts(
    customerIds: readonly number[],
  ): Promise<CustomerContact[]> {
    if (customerIds.length === 0) return [];
    return this.db
      .select({
        customerId: customers.customerId,
        email: customers.email,
        firstName: customers.firstName,
        lastName: customers.lastName,
        deleted: customers.deleted,
        deletedEmail: customers.deletedEmail,
      })
      .from(customers)
      .where(inArray(customers.customerId, [...new Set(customerIds)]));
  }

  /** The ids of the customers whose email starts with `prefix`, any case. */
  async findIdsByEmailPrefix(prefix: string): Promise<number[]> {
    const found = await this.db
      .select({ customerId: customers.customerId })
      .from(customers)
      .where(
        and(
          like(customers.email, prefixPattern(prefix.toLowerCase())),
          gt(customers.email, ''),
        ),
      );
    return found.map((customer) => customer.customerId);
  }

  /** A page of customers for the admin list, newest first. */
  async findAdminPage(
    query: AdminCustomerQuery,
    page: PageRequest,
  ): Promise<Page<Customer>> {
    const where = adminFilter(query);
    const [items, [total]] = await Promise.all([
      this.db
        .select(COLUMNS)
        .from(customers)
        .where(where)
        .orderBy(desc(customers.customerId))
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(customers).where(where),
    ]);
    return { items: items.map(toCustomer), totalCount: total.value };
  }

  /**
   * Up to `limit` customers that pass the filters, newest first, for an
   * export: without passwords, tokens or addresses.
   */
  findAdminExport(
    query: AdminCustomerQuery,
    limit: number,
  ): Promise<CustomerExportRow[]> {
    return this.db
      .select(CUSTOMER_EXPORT_COLUMNS)
      .from(customers)
      .where(adminFilter(query))
      .orderBy(desc(customers.customerId))
      .limit(limit);
  }

  /**
   * Changes account fields an administrator manages and returns the stored
   * customer, or null when there is no such customer or it was deleted.
   * Deactivating also raises the token version, so every token stays
   * rejected after the account is activated again.
   */
  async updateAccount(
    customerId: number,
    change: CustomerAccountChange,
    executor: Database | Transaction = this.db,
  ): Promise<Customer | null> {
    const [updated] = await executor
      .update(customers)
      .set({
        ...change,
        ...(change.active === false
          ? { tokenVersion: sql`${customers.tokenVersion} + 1` }
          : {}),
      })
      .where(and(eq(customers.customerId, customerId), LIVE))
      .returning(COLUMNS);
    return updated ? toCustomer(updated) : null;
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
  async softDelete(
    customerId: number,
    now: Date,
    executor: Database | Transaction = this.db,
  ): Promise<Customer | null> {
    const [deleted] = await executor
      .update(customers)
      .set({
        deleted: true,
        deletedAt: now,
        // The right-hand sides see the row as it was before this update.
        deletedEmail: sql`${customers.email}`,
        deletedPhone: sql`${customers.phone}`,
        email: null,
        phone: null,
        passwordHash: null,
        ...NO_PASSWORD_RECOVERY,
        passwordRecoveryRequestedAt: null,
        addresses: [],
        active: false,
        tokenVersion: sql`${customers.tokenVersion} + 1`,
      })
      .where(and(eq(customers.customerId, customerId), LIVE))
      .returning(COLUMNS);
    return deleted ? toCustomer(deleted) : null;
  }

  /**
   * Writes the admin roster counter in the transaction `tx`, before it reads
   * the administrators (see `ADMIN_ROSTER_COUNTER`).
   */
  async lockAdminRoster(tx: Transaction): Promise<void> {
    await tx
      .insert(counters)
      .values({ name: ADMIN_ROSTER_COUNTER, seq: 1 })
      .onConflictDoUpdate({
        target: counters.name,
        set: { seq: sql`${counters.seq} + 1` },
      });
  }

  /**
   * Active customers other than `customerId` whose roles let them manage
   * customers, so they could give the role back.
   */
  async countOtherActiveAdmins(
    customerId: number,
    executor: Database | Transaction = this.db,
  ): Promise<number> {
    const [total] = await executor
      .select({ value: count() })
      .from(customers)
      .where(
        and(
          ne(customers.customerId, customerId),
          arrayOverlaps(
            customers.roles,
            rolesWithPermission(Permission.ManageCustomers),
          ),
          eq(customers.active, true),
        ),
      );
    return total.value;
  }

  /**
   * Gives the customer with this (normalized) email a role, keeping the ones
   * they have, and `Registered`, which customers saved before roles existed
   * had without storing it. Returns false when there is no such customer.
   */
  async addRole(email: string, role: string): Promise<boolean> {
    const withRegistered = sql`(case when 'Registered' = any(${customers.roles}) then ${customers.roles} else array_append(${customers.roles}, 'Registered') end)`;
    const updated = await this.db
      .update(customers)
      .set({
        roles: sql`(case when ${role} = any(${withRegistered}) then ${withRegistered} else array_append(${withRegistered}, ${role}) end)`,
      })
      .where(and(eq(customers.email, email), gt(customers.email, '')))
      .returning({ id: customers.customerId });
    return updated.length > 0;
  }

  private toDuplicateError(
    error: unknown,
  ): DuplicateCustomerContactError | null {
    if (isDuplicateKeyOn(error, CUSTOMER_EMAIL_UNIQUE)) {
      return new DuplicateCustomerContactError('email');
    }
    if (isDuplicateKeyOn(error, CUSTOMER_PHONE_UNIQUE)) {
      return new DuplicateCustomerContactError('phone');
    }
    return null;
  }
}

/** What reserving a sign-in attempt found. */
export type LoginAttempt =
  | { status: 'reserved'; customer: CustomerWithPassword }
  /** Sign-in is locked after too many wrong passwords. */
  | { status: 'locked'; lockedUntil: Date }
  | { status: 'unknown' };

/** The filters of the admin customer list and export. */
function adminFilter(query: AdminCustomerQuery): SQL | undefined {
  const filters: (SQL | undefined)[] = [];
  if (query.text && looksLikeEmail(query.text)) {
    filters.push(
      like(customers.email, prefixPattern(query.text.toLowerCase())),
      gt(customers.email, ''),
    );
  } else if (query.text) {
    const contains = containsPattern(query.text);
    filters.push(
      or(
        ilike(customers.email, contains),
        ilike(customers.firstName, contains),
        ilike(customers.lastName, contains),
        ilike(customers.phone, contains),
        /^\d{1,10}$/.test(query.text)
          ? eq(customers.customerId, Number(query.text))
          : undefined,
      ),
    );
  }
  if (query.role !== undefined) {
    filters.push(sql`${query.role} = any(${customers.roles})`);
  }
  if (query.active !== undefined)
    filters.push(eq(customers.active, query.active));
  filters.push(eq(customers.deleted, query.deleted === true));
  return and(...filters);
}
