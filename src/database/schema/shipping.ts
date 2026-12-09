import {
  boolean,
  integer,
  numeric,
  pgTable,
  text,
  unique,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common.js';

export const shippingMethods = pgTable('shipping_methods', {
  shippingMethodId: integer('shipping_method_id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  displayOrder: integer('display_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

export const shippingRates = pgTable(
  'shipping_rates',
  {
    shippingRateId: integer('shipping_rate_id').primaryKey(),
    shippingMethodId: integer('shipping_method_id').notNull(),
    districtId: integer('district_id'),
    cityId: integer('city_id'),
    rate: numeric('rate', {
      precision: 12,
      scale: 2,
      mode: 'number',
    }).notNull(),
    ...timestamps,
  },
  (t) => [
    // Null district / city mean "everywhere": nulls count as equal.
    unique('shipping_rates_scope_uq')
      .on(t.shippingMethodId, t.districtId, t.cityId)
      .nullsNotDistinct(),
  ],
);
