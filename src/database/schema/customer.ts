import { sql } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { CustomerAddress } from '../../modules/customer/schemas/customer-address.schema.js';
import { timestamps, tstz } from './common.js';

export const customers = pgTable(
  'customers',
  {
    customerId: integer('customer_id').primaryKey(),
    email: text('email'),
    gender: text('gender'),
    firstName: text('first_name'),
    lastName: text('last_name'),
    dateOfBirth: text('date_of_birth'),
    streetAddress: text('street_address'),
    zipPostalCode: text('zip_postal_code'),
    area: text('area'),
    districtId: integer('district_id'),
    cityId: integer('city_id'),
    phone: text('phone'),
    newsletter: boolean('newsletter'),
    passwordHash: text('password_hash'),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: tstz('locked_until'),
    roles: text('roles')
      .array()
      .notNull()
      .default(sql`'{Registered}'::text[]`),
    active: boolean('active').notNull().default(true),
    passwordChangedAt: tstz('password_changed_at'),
    tokenVersion: integer('token_version').notNull().default(0),
    passwordRecoveryTokenHash: text('password_recovery_token_hash'),
    passwordRecoveryExpiresAt: tstz('password_recovery_expires_at'),
    passwordRecoveryRequestedAt: tstz('password_recovery_requested_at'),
    /** At most `addressMaxPerCustomer` entries; replaced with the row. */
    addresses: jsonb('addresses')
      .$type<CustomerAddress[]>()
      .notNull()
      .default([]),
    lastAddressId: integer('last_address_id').notNull().default(0),
    defaultAddressId: integer('default_address_id'),
    deleted: boolean('deleted').notNull().default(false),
    deletedAt: tstz('deleted_at'),
    deletedEmail: text('deleted_email'),
    deletedPhone: text('deleted_phone'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('customers_email_uq')
      .on(t.email)
      .where(sql`${t.email} > ''`),
    uniqueIndex('customers_phone_uq')
      .on(t.phone)
      .where(sql`${t.phone} > ''`),
    uniqueIndex('customers_recovery_token_uq')
      .on(t.passwordRecoveryTokenHash)
      .where(sql`${t.passwordRecoveryTokenHash} is not null`),
  ],
);
