import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz } from './common.js';

/** The owner's coupon codes; guest rows expire (`expires_at`), see the purge job. */
export const cartStates = pgTable(
  'cart_states',
  {
    id: serial('id').primaryKey(),
    ownerKey: text('owner_key').notNull(),
    customerId: integer('customer_id'),
    deviceId: text('device_id'),
    couponCodes: text('coupon_codes').array().notNull().default([]),
    expiresAt: tstz('expires_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('cart_states_owner_key_uq').on(t.ownerKey),
    index('cart_states_expires_idx').on(t.expiresAt),
  ],
);

/** Cart lines and wishlist lines. `id` is the public item id (integer). */
export const shoppingCartItems = pgTable(
  'shopping_cart_items',
  {
    id: serial('id').primaryKey(),
    owner: text('owner').notNull(),
    shoppingCartType: text('shopping_cart_type')
      .notNull()
      .default('ShoppingCart'),
    customerId: integer('customer_id'),
    deviceId: text('device_id'),
    productId: integer('product_id').notNull(),
    attributes: jsonb('attributes')
      .$type<{ attributeId: number; valueIds: number[] }[]>()
      .notNull()
      .default([]),
    attributesKey: text('attributes_key').notNull().default(''),
    quantity: integer('quantity').notNull(),
    expiresAt: tstz('expires_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('shopping_cart_items_line_uq').on(
      t.owner,
      t.shoppingCartType,
      t.productId,
      t.attributesKey,
    ),
    index('shopping_cart_items_type_updated_idx').on(
      t.shoppingCartType,
      t.updatedAt.desc().nullsFirst(),
    ),
    index('shopping_cart_items_expires_idx').on(t.expiresAt),
  ],
);
