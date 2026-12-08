import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { CustomerRole } from '../../security/permissions.js';
import type { CustomerProfile } from '../interfaces/customer-profile.interface.js';
import { escapeRegex } from '../../../common/utils/regex.util.js';
import {
  type CustomerAddress,
  CustomerAddressSchema,
} from './customer-address.schema.js';

/**
 * The filter of the email and phone indexes: only non-empty values must be
 * unique, since many customers may have no email.
 */
const NON_EMPTY_STRING = { $type: 'string', $gt: '' } as const;

/**
 * Matches an email or phone equal to `value` in a way MongoDB can answer
 * from that field's partial unique index: it uses a partial index only
 * when the query repeats the index's filter. Matches nothing for ''.
 */
export const indexedContact = (value: string) =>
  ({ $eq: value, ...NON_EMPTY_STRING }) as const;

/**
 * Matches emails that start with `prefix`, from the email index. Emails
 * are stored lowercased, so the prefix is too.
 */
export const indexedEmailPrefix = (prefix: string) =>
  ({
    $regex: `^${escapeRegex(prefix.toLowerCase())}`,
    ...NON_EMPTY_STRING,
  }) as const;

@Schema({ collection: 'customers', timestamps: true })
export class Customer implements CustomerProfile {
  /** Public numeric id, carried as `CustomerId` in the customer token. */
  @Prop({ type: Number, required: true, unique: true })
  customerId: number;

  @Prop({ type: String, default: null, trim: true, lowercase: true })
  email: string | null;

  @Prop({ type: String, default: null })
  gender: string | null;

  @Prop({ type: String, default: null })
  firstName: string | null;

  @Prop({ type: String, default: null })
  lastName: string | null;

  @Prop({ type: String, default: null })
  dateOfBirth: string | null;

  @Prop({ type: String, default: null })
  streetAddress: string | null;

  @Prop({ type: String, default: null })
  zipPostalCode: string | null;

  @Prop({ type: String, default: null })
  area: string | null;

  @Prop({ type: Number, default: null })
  districtId: number | null;

  @Prop({ type: Number, default: null })
  cityId: number | null;

  @Prop({ type: String, default: null, trim: true })
  phone: string | null;

  @Prop({ type: Boolean, default: null })
  newsletter: boolean | null;

  /** scrypt hash (see PasswordHasher). Never loaded unless selected. */
  @Prop({ type: String, default: null, select: false })
  passwordHash?: string | null;

  /** Wrong passwords since the last successful sign-in or lockout. */
  @Prop({ type: Number, default: 0 })
  failedLoginAttempts: number;

  /** Sign-in is refused until this time after too many wrong passwords. */
  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  /**
   * Customer roles (`CustomerRole`), which grant admin permissions. Customers
   * saved before roles existed have none stored and count as `Registered`.
   */
  @Prop({ type: [String], default: () => [CustomerRole.Registered] })
  roles?: string[];

  /**
   * False when an administrator deactivated the account: it cannot sign in,
   * and its tokens are rejected. Customers saved before this field existed
   * are active.
   */
  @Prop({ type: Boolean, default: true })
  active?: boolean;

  /** When the password was last changed: tokens issued before it are rejected. */
  @Prop({ type: Date, default: null })
  passwordChangedAt?: Date | null;

  /**
   * Signed into every token as `pv`; a token with another version is
   * rejected. Raised when the password changes or is recovered and when an
   * administrator deactivates the account, which signs out every token at
   * once. Customers saved before this field existed, and tokens without
   * `pv`, count as 0.
   */
  @Prop({ type: Number, default: 0 })
  tokenVersion?: number;

  /**
   * SHA-256 of the pending password recovery token, sent by email; the token
   * itself is never stored. Cleared when it is used or the password changes.
   */
  @Prop({ type: String, default: null, select: false })
  passwordRecoveryTokenHash?: string | null;

  /** When the pending password recovery token stops working. */
  @Prop({ type: Date, default: null })
  passwordRecoveryExpiresAt?: Date | null;

  /** When password recovery was last asked for, to space out its emails. */
  @Prop({ type: Date, default: null })
  passwordRecoveryRequestedAt?: Date | null;

  /** The address book, at most the `addressMaxPerCustomer` setting. */
  @Prop({ type: [CustomerAddressSchema], default: [] })
  addresses?: CustomerAddress[];

  /** The last `addressId` given out, so ids are never reused. */
  @Prop({ type: Number, default: 0 })
  lastAddressId?: number;

  /** The chosen default address; read it with `defaultAddressIdOf`. */
  @Prop({ type: Number, default: null })
  defaultAddressId?: number | null;

  /**
   * True once an administrator deleted the account, as nopCommerce's soft
   * delete: the record stays for its orders and reports, but it cannot sign
   * in or be changed, and its email and phone (moved to `deletedEmail` and
   * `deletedPhone`) are free for a new account. Customers saved before this
   * field existed are not deleted.
   */
  @Prop({ type: Boolean, default: false })
  deleted?: boolean;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  /** The email the account had when it was deleted. */
  @Prop({ type: String, default: null })
  deletedEmail?: string | null;

  /** The phone the account had when it was deleted. */
  @Prop({ type: String, default: null })
  deletedPhone?: string | null;

  /** Set by `timestamps`. */
  createdAt: Date;
  updatedAt: Date;
}

export type CustomerDocument = HydratedDocument<Customer>;

export const CustomerSchema = SchemaFactory.createForClass(Customer);

CustomerSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: NON_EMPTY_STRING } },
);
CustomerSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { phone: NON_EMPTY_STRING } },
);
CustomerSchema.index(
  { passwordRecoveryTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { passwordRecoveryTokenHash: { $type: 'string' } },
  },
);
