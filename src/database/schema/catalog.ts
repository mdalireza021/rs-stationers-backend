import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  ProductAttribute,
  ProductPicture,
  ProductSpecification,
} from '../../modules/catalog/schemas/product.schema.js';
import { timestamps, tsvector } from './common.js';

const money = (name: string) =>
  numeric(name, { precision: 12, scale: 2, mode: 'number' });

export const categories = pgTable(
  'categories',
  {
    categoryId: integer('category_id').primaryKey(),
    name: text('name').notNull(),
    seName: text('se_name').notNull(),
    description: text('description'),
    parentCategoryId: integer('parent_category_id'),
    pictureUrl: text('picture_url'),
    published: boolean('published').notNull().default(true),
    deleted: boolean('deleted').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    showOnHomepage: boolean('show_on_homepage').notNull().default(false),
    includeInTopMenu: boolean('include_in_top_menu').notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('categories_se_name_uq').on(t.seName)],
);

export const manufacturers = pgTable(
  'manufacturers',
  {
    manufacturerId: integer('manufacturer_id').primaryKey(),
    name: text('name').notNull(),
    seName: text('se_name').notNull(),
    description: text('description'),
    pictureUrl: text('picture_url'),
    published: boolean('published').notNull().default(true),
    deleted: boolean('deleted').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('manufacturers_se_name_uq').on(t.seName)],
);

/**
 * Pictures, specifications and attributes (with their values) are read and
 * written together with the product, so they are JSONB. Combinations carry
 * stock that checkout decrements atomically, so they are their own table.
 */
export const products = pgTable(
  'products',
  {
    productId: integer('product_id').primaryKey(),
    seName: text('se_name').notNull(),
    published: boolean('published').notNull().default(true),
    deleted: boolean('deleted').notNull().default(false),
    name: text('name').notNull(),
    shortDescription: text('short_description'),
    fullDescription: text('full_description'),
    sku: text('sku'),
    price: money('price').notNull(),
    oldPrice: money('old_price'),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    orderMinimumQuantity: integer('order_minimum_quantity')
      .notNull()
      .default(1),
    orderMaximumQuantity: integer('order_maximum_quantity')
      .notNull()
      .default(10000),
    disableBuyButton: boolean('disable_buy_button').notNull().default(false),
    isFreeShipping: boolean('is_free_shipping').notNull().default(false),
    deliveryDate: text('delivery_date'),
    pictures: jsonb('pictures').$type<ProductPicture[]>().notNull().default([]),
    manufacturerIds: integer('manufacturer_ids')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    categoryIds: integer('category_ids')
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    showOnHomepage: boolean('show_on_homepage').notNull().default(false),
    markAsNew: boolean('mark_as_new').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    specifications: jsonb('specifications')
      .$type<ProductSpecification[]>()
      .notNull()
      .default([]),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    attributes: jsonb('attributes')
      .$type<ProductAttribute[]>()
      .notNull()
      .default([]),
    /** Weighted name(A) sku(A) tags(B) shortDescription(D); set by a trigger. */
    searchVector: tsvector('search_vector'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('products_se_name_uq').on(t.seName),
    index('products_search_idx').using('gin', t.searchVector),
    index('products_category_ids_idx').using('gin', t.categoryIds),
    index('products_manufacturer_ids_idx').using('gin', t.manufacturerIds),
    index('products_price_idx').on(t.price),
    index('products_show_on_homepage_idx').on(t.showOnHomepage),
  ],
);

export const productCombinations = pgTable(
  'product_combinations',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.productId, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    attributes: jsonb('attributes')
      .$type<{ attributeId: number; valueId: number }[]>()
      .notNull()
      .default([]),
    attributesKey: text('attributes_key').notNull().default(''),
    sku: text('sku'),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    overriddenPrice: money('overridden_price'),
    overriddenOldPrice: money('overridden_old_price'),
    pictureId: integer('picture_id'),
  },
  (t) => [
    index('product_combinations_product_idx').on(t.productId, t.position),
    uniqueIndex('product_combinations_key_uq').on(t.productId, t.attributesKey),
  ],
);
