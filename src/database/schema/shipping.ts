import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz } from './common.js';
import { districts } from './directory.js';

const money = (name: string) =>
  numeric(name, { precision: 12, scale: 2, mode: 'number' });

export const shippingMethods = pgTable(
  'shipping_methods',
  {
    shippingMethodId: integer('shipping_method_id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    displayOrder: integer('display_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    /** The one fixed delivery charge, in Taka. */
    charge: money('charge').notNull().default(0),
    /** Goes up each time `charge` changes; see `shipping_price_history`. */
    priceVersion: integer('price_version').notNull().default(1),
    /** Set once, when the method is archived: it is never offered again. */
    archivedAt: tstz('archived_at'),
    ...timestamps,
  },
  (t) => [
    check('shipping_methods_charge_check', sql`${t.charge} >= 0`),
    check('shipping_methods_price_version_check', sql`${t.priceVersion} >= 1`),
    uniqueIndex('shipping_methods_name_uq')
      .on(sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
  ],
);

/** Which method delivers to a district: the primary key allows only one. */
export const districtShippingMethods = pgTable(
  'district_shipping_methods',
  {
    districtId: integer('district_id')
      .primaryKey()
      .references(() => districts.districtId, { onDelete: 'restrict' }),
    shippingMethodId: integer('shipping_method_id')
      .notNull()
      .references(() => shippingMethods.shippingMethodId, {
        onDelete: 'restrict',
      }),
    ...timestamps,
  },
  (t) => [index('district_shipping_methods_method_idx').on(t.shippingMethodId)],
);

/** Every charge a method has had, one row per price version. */
export const shippingPriceHistory = pgTable(
  'shipping_price_history',
  {
    shippingMethodId: integer('shipping_method_id')
      .notNull()
      .references(() => shippingMethods.shippingMethodId, {
        onDelete: 'restrict',
      }),
    priceVersion: integer('price_version').notNull(),
    /** Null for the first charge of a method. */
    previousCharge: money('previous_charge'),
    charge: money('charge').notNull(),
    /** Null when a script set it. */
    changedByCustomerId: integer('changed_by_customer_id'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: 'shipping_price_history_pk',
      columns: [t.shippingMethodId, t.priceVersion],
    }),
    check('shipping_price_history_charge_check', sql`${t.charge} >= 0`),
  ],
);

/**
 * Rates by district and area, replaced by one charge per method. Nothing
 * reads it; the table is kept so the previous release can be rolled back to.
 */
export const shippingRates = pgTable(
  'shipping_rates',
  {
    shippingRateId: integer('shipping_rate_id').primaryKey(),
    shippingMethodId: integer('shipping_method_id').notNull(),
    districtId: integer('district_id'),
    cityId: integer('city_id'),
    rate: money('rate').notNull(),
    ...timestamps,
  },
  (t) => [
    // Null district / city mean "everywhere": nulls count as equal.
    unique('shipping_rates_scope_uq')
      .on(t.shippingMethodId, t.districtId, t.cityId)
      .nullsNotDistinct(),
  ],
);
