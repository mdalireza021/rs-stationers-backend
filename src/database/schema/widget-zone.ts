/**
 * Widget zones: named, hand-curated product lists an administrator fills
 * (Featured, Trending, Special offers...). A zone holds products of the new
 * catalog in an order of the administrator's choosing; the same product may
 * sit in any number of zones.
 *
 * `position` is kept contiguous (0..n-1) by the service under a lock on the
 * zone row, so it has no unique constraint: a reorder would otherwise trip
 * over itself half way through.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz } from './common.js';
import { catalogProducts } from './product-catalog.js';

export const widgetZones = pgTable(
  'widget_zones',
  {
    zoneId: integer('zone_id').primaryKey(),
    name: text('name').notNull(),
    /** A stable key for clients: lower case words joined by hyphens. */
    systemName: text('system_name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    /** Where the zone sits among the zones; lowest first. */
    displayOrder: integer('display_order').notNull().default(0),
    /** Optional window in which an active zone is shown to customers. */
    startsAt: tstz('starts_at'),
    endsAt: tstz('ends_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('widget_zones_name_uq').on(sql`lower(${t.name})`),
    uniqueIndex('widget_zones_system_name_uq').on(t.systemName),
    index('widget_zones_active_order_idx').on(
      t.isActive,
      t.displayOrder,
      t.zoneId,
    ),
    check('widget_zones_name_check', sql`btrim(${t.name}) <> ''`),
    check(
      'widget_zones_system_name_check',
      sql`${t.systemName} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.systemName}) <= 64`,
    ),
    check('widget_zones_dates_check', sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const widgetZoneProducts = pgTable(
  'widget_zone_products',
  {
    zoneId: integer('zone_id')
      .notNull()
      .references(() => widgetZones.zoneId, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({
      name: 'widget_zone_products_pk',
      columns: [t.zoneId, t.productId],
    }),
    index('widget_zone_products_order_idx').on(
      t.zoneId,
      t.position,
      t.productId,
    ),
    index('widget_zone_products_product_idx').on(t.productId),
    check('widget_zone_products_position_check', sql`${t.position} >= 0`),
  ],
);
