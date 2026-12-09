import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { timestamps } from './common.js';

export const districts = pgTable(
  'districts',
  {
    districtId: integer('district_id').primaryKey(),
    name: text('name').notNull(),
    published: boolean('published').notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('districts_name_uq').on(sql`lower(${t.name})`)],
);

export const cities = pgTable(
  'cities',
  {
    cityId: integer('city_id').primaryKey(),
    districtId: integer('district_id').notNull(),
    name: text('name').notNull(),
    published: boolean('published').notNull().default(true),
    displayOrder: integer('display_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('cities_district_order_idx').on(t.districtId, t.displayOrder, t.name),
    uniqueIndex('cities_district_name_uq').on(
      t.districtId,
      sql`lower(${t.name})`,
    ),
  ],
);
