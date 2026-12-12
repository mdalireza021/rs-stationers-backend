import {
  index,
  check,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { timestamps, tstz } from './common.js';
import { catalogProductVariants } from './product-catalog.js';

/** What is kept beside an owner's lines; guest rows expire (`expires_at`), see the purge job. */
export const cartStates = pgTable(
  'cart_states',
  {
    id: serial('id').primaryKey(),
    ownerKey: text('owner_key').notNull(),
    customerId: integer('customer_id'),
    deviceId: text('device_id'),
    /** The coupon the customer applied to this cart, rechecked on each use. */
    couponCode: text('coupon_code'),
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
    /** An old-catalog product; null on a variant line. */
    productId: integer('product_id'),
    /** A variant of the new catalog; null on an old-catalog line. */
    productVariantId: uuid('product_variant_id').references(
      () => catalogProductVariants.id,
      { onDelete: 'cascade' },
    ),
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
    uniqueIndex('shopping_cart_items_variant_uq')
      .on(t.owner, t.shoppingCartType, t.productVariantId)
      .where(sql`${t.productVariantId} is not null`),
    index('shopping_cart_items_variant_idx').on(t.productVariantId),
    check(
      'shopping_cart_items_product_check',
      sql`num_nonnulls(${t.productId}, ${t.productVariantId}) = 1`,
    ),
    index('shopping_cart_items_type_updated_idx').on(
      t.shoppingCartType,
      t.updatedAt.desc().nullsFirst(),
    ),
    index('shopping_cart_items_expires_idx').on(t.expiresAt),
  ],
);
