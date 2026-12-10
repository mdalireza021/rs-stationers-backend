/**
 * The variant-based product model, in the PostgreSQL schema `catalog`. It
 * replaces `catalog.ts` (the tables in `public`) module by module; the names
 * here start with `catalog` so the two can live side by side until then.
 *
 * Rows are identified by UUID. `code` is the public number that carts, orders
 * and the apps use (from `IdSequenceService`).
 *
 * Rules no constraint can express are deferred triggers (migration
 * migrations `0006`, `0008`, `0011`): an ACTIVE product has an active variant with a
 * price, every live variant has one option per axis, and a SIMPLE
 * product has no axes and one variant.
 *
 * Unique constraints that composite foreign keys point at must be `unique()`
 * (created with the table), not `uniqueIndex()` (created after the keys).
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgSchema,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz, tsvector } from './common.js';
import { orders } from './order.js';

export const catalogSchema = pgSchema('catalog');

export type CatalogProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type CatalogProductType = 'SIMPLE' | 'VARIABLE';
/** Whether a category or brand is shown. */
export type CatalogStatus = 'ACTIVE' | 'INACTIVE';
export const CATALOG_INPUT_TYPES = [
  'TEXT',
  'NUMBER',
  'BOOLEAN',
  'SELECT',
  'MULTI_SELECT',
] as const;
export type CatalogInputType = (typeof CATALOG_INPUT_TYPES)[number];
/** What an attribute is for; fixed when it is created. */
export const CATALOG_ATTRIBUTE_SCOPES = [
  'PRODUCT_SPECIFICATION',
  'VARIANT_OPTION',
] as const;
export type CatalogAttributeScope = (typeof CATALOG_ATTRIBUTE_SCOPES)[number];
export type InventoryMovementType =
  | 'RECEIPT'
  | 'RETURN'
  | 'ADJUSTMENT'
  | 'COUNT'
  | 'SAFETY_STOCK'
  | 'RESERVE'
  | 'RELEASE'
  | 'EXPIRE'
  | 'FULFILL';
export type ReservationStatus =
  'PENDING' | 'CONFIRMED' | 'CONSUMED' | 'RELEASED' | 'EXPIRED';

const id = () => uuid('id').primaryKey().defaultRandom();
const code = () => integer('code').notNull();
/** Exact decimals, read and written as strings. */
const money = (name: string) => numeric(name, { precision: 12, scale: 2 });
/** Lower case, with nothing that would break out of a URL path segment. */
const validSlug = (column: AnyPgColumn): SQL =>
  sql`${column} <> '' and ${column} = lower(${column}) and ${column} !~ '[[:space:]/?#]'`;

const seo = {
  metaTitle: text('meta_title'),
  metaDescription: text('meta_description'),
  metaKeywords: text('meta_keywords'),
};

export const catalogCategories = catalogSchema.table(
  'categories',
  {
    id: id(),
    code: code(),
    parentId: uuid('parent_id').references(
      (): AnyPgColumn => catalogCategories.id,
      { onDelete: 'restrict' },
    ),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    status: text('status').$type<CatalogStatus>().notNull().default('ACTIVE'),
    displayOrder: integer('display_order').notNull().default(0),
    showOnHomepage: boolean('show_on_homepage').notNull().default(false),
    includeInTopMenu: boolean('include_in_top_menu').notNull().default(true),
    ...seo,
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    unique('categories_code_uq').on(t.code),
    unique('categories_slug_uq').on(t.slug),
    check('categories_slug_check', validSlug(t.slug)),
    check(
      'categories_status_check',
      sql`${t.status} in ('ACTIVE', 'INACTIVE')`,
    ),
    check('categories_parent_check', sql`${t.parentId} <> ${t.id}`),
    index('categories_parent_idx').on(t.parentId, t.displayOrder),
  ],
);

export const catalogBrands = catalogSchema.table(
  'brands',
  {
    id: id(),
    code: code(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    status: text('status').$type<CatalogStatus>().notNull().default('ACTIVE'),
    displayOrder: integer('display_order').notNull().default(0),
    ...seo,
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    unique('brands_code_uq').on(t.code),
    unique('brands_slug_uq').on(t.slug),
    check('brands_slug_check', validSlug(t.slug)),
    check('brands_status_check', sql`${t.status} in ('ACTIVE', 'INACTIVE')`),
  ],
);

/** What is shared by all variants. SKU, price and stock are per variant. */
export const catalogProducts = catalogSchema.table(
  'products',
  {
    id: id(),
    code: code(),
    brandId: uuid('brand_id').references(() => catalogBrands.id, {
      onDelete: 'restrict',
    }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    shortDescription: text('short_description'),
    description: text('description'),
    status: text('status')
      .$type<CatalogProductStatus>()
      .notNull()
      .default('DRAFT'),
    productType: text('product_type')
      .$type<CatalogProductType>()
      .notNull()
      .default('SIMPLE'),
    /** When it first became ACTIVE; kept when it is archived. */
    publishedAt: tstz('published_at'),
    isFreeShipping: boolean('is_free_shipping').notNull().default(false),
    deliveryEstimate: text('delivery_estimate'),
    showOnHomepage: boolean('show_on_homepage').notNull().default(false),
    markAsNew: boolean('mark_as_new').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    ...seo,
    /** Weighted name(A) tags(B) shortDescription(D); set by a trigger. */
    searchVector: tsvector('search_vector'),
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    unique('products_code_uq').on(t.code),
    unique('products_slug_uq').on(t.slug),
    check('products_slug_check', validSlug(t.slug)),
    check(
      'products_status_check',
      sql`${t.status} in ('DRAFT', 'ACTIVE', 'ARCHIVED')`,
    ),
    check(
      'products_type_check',
      sql`${t.productType} in ('SIMPLE', 'VARIABLE')`,
    ),
    check(
      'products_published_at_check',
      sql`${t.status} <> 'ACTIVE' or ${t.publishedAt} is not null`,
    ),
    index('products_brand_idx').on(t.brandId),
    index('products_status_order_idx').on(t.status, t.displayOrder),
    index('products_search_idx').using('gin', t.searchVector),
    index('products_tags_idx').using('gin', t.tags),
  ],
);

export const catalogProductCategories = catalogSchema.table(
  'product_categories',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => catalogCategories.id, { onDelete: 'restrict' }),
    isPrimary: boolean('is_primary').notNull().default(false),
  },
  (t) => [
    primaryKey({
      name: 'product_categories_pk',
      columns: [t.productId, t.categoryId],
    }),
    uniqueIndex('product_categories_primary_uq')
      .on(t.productId)
      .where(sql`${t.isPrimary}`),
    index('product_categories_category_idx').on(t.categoryId),
  ],
);

/** Former slugs, so old links can be redirected permanently. */
export const catalogProductSlugHistory = catalogSchema.table(
  'product_slug_history',
  {
    slug: text('slug').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [index('product_slug_history_product_idx').on(t.productId)],
);

export const catalogAttributeDefinitions = catalogSchema.table(
  'attribute_definitions',
  {
    id: id(),
    code: code(),
    /** Stable machine name, e.g. `color`. */
    key: text('key').notNull(),
    name: text('name').notNull(),
    inputType: text('input_type').$type<CatalogInputType>().notNull(),
    /** A specification of the product, or what its variants differ by. */
    scope: text('scope').$type<CatalogAttributeScope>().notNull(),
    /** E.g. `ml`, `g`, `inch`. */
    unit: text('unit'),
    ...timestamps,
  },
  (t) => [
    unique('attribute_definitions_code_uq').on(t.code),
    unique('attribute_definitions_key_uq').on(t.key),
    // Targets of the composite foreign keys that keep types and scopes apart.
    unique('attribute_definitions_id_type_uq').on(t.id, t.inputType),
    unique('attribute_definitions_id_scope_uq').on(t.id, t.scope),
    unique('attribute_definitions_id_type_scope_uq').on(
      t.id,
      t.inputType,
      t.scope,
    ),
    check(
      'attribute_definitions_key_check',
      sql`${t.key} ~ '^[a-z][a-z0-9_]*$'`,
    ),
    check(
      'attribute_definitions_input_type_check',
      sql`${t.inputType} in ('TEXT', 'NUMBER', 'BOOLEAN', 'SELECT', 'MULTI_SELECT')`,
    ),
    check(
      'attribute_definitions_scope_check',
      sql`${t.scope} in ('PRODUCT_SPECIFICATION', 'VARIANT_OPTION')`,
    ),
    // A variant has exactly one of a set of options.
    check(
      'attribute_definitions_variant_type_check',
      sql`${t.scope} <> 'VARIANT_OPTION' or ${t.inputType} = 'SELECT'`,
    ),
  ],
);

export const catalogAttributeOptions = catalogSchema.table(
  'attribute_options',
  {
    id: id(),
    code: code(),
    attributeId: uuid('attribute_id').notNull(),
    /** The attribute's type: only select attributes can have options. */
    inputType: text('input_type').notNull().default('SELECT'),
    value: text('value').notNull(),
    swatchHex: text('swatch_hex'),
    displayOrder: integer('display_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique('attribute_options_code_uq').on(t.code),
    unique('attribute_options_id_attribute_uq').on(t.id, t.attributeId),
    uniqueIndex('attribute_options_value_uq').on(
      t.attributeId,
      sql`lower(${t.value})`,
    ),
    check(
      'attribute_options_type_check',
      sql`${t.inputType} in ('SELECT', 'MULTI_SELECT')`,
    ),
    check(
      'attribute_options_swatch_check',
      sql`${t.swatchHex} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
    foreignKey({
      name: 'attribute_options_attribute_fk',
      columns: [t.attributeId, t.inputType],
      foreignColumns: [
        catalogAttributeDefinitions.id,
        catalogAttributeDefinitions.inputType,
      ],
    }).onDelete('restrict'),
  ],
);

/** Which attributes a category's products are described and varied by. */
export const catalogCategoryAttributes = catalogSchema.table(
  'category_attributes',
  {
    categoryId: uuid('category_id')
      .notNull()
      .references(() => catalogCategories.id, { onDelete: 'cascade' }),
    attributeId: uuid('attribute_id')
      .notNull()
      .references(() => catalogAttributeDefinitions.id, {
        onDelete: 'restrict',
      }),
    isRequired: boolean('is_required').notNull().default(false),
    isFilterable: boolean('is_filterable').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: 'category_attributes_pk',
      columns: [t.categoryId, t.attributeId],
    }),
    index('category_attributes_attribute_idx').on(t.attributeId),
  ],
);

/** Specifications: one typed value per row; a select may have several rows. */
export const catalogProductAttributeValues = catalogSchema.table(
  'product_attribute_values',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    attributeId: uuid('attribute_id').notNull(),
    inputType: text('input_type').$type<CatalogInputType>().notNull(),
    /** Always a specification: variant options are never stored here. */
    scope: text('scope').notNull().default('PRODUCT_SPECIFICATION'),
    optionId: uuid('option_id'),
    valueText: text('value_text'),
    valueNumber: numeric('value_number', { precision: 14, scale: 4 }),
    valueBoolean: boolean('value_boolean'),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (t) => [
    unique('product_attribute_values_uq')
      .on(t.productId, t.attributeId, t.optionId)
      .nullsNotDistinct(),
    // Only a multi-select has more than one row per attribute.
    uniqueIndex('product_attribute_values_single_uq')
      .on(t.productId, t.attributeId)
      .where(sql`${t.inputType} <> 'MULTI_SELECT'`),
    // Exactly the column that belongs to the attribute's type is filled.
    check(
      'product_attribute_values_value_check',
      sql`num_nonnulls(${t.optionId}, ${t.valueText}, ${t.valueNumber}, ${t.valueBoolean}) = 1 and case when ${t.inputType} in ('SELECT', 'MULTI_SELECT') then ${t.optionId} is not null when ${t.inputType} = 'TEXT' then ${t.valueText} is not null when ${t.inputType} = 'NUMBER' then ${t.valueNumber} is not null when ${t.inputType} = 'BOOLEAN' then ${t.valueBoolean} is not null else false end`,
    ),
    check(
      'product_attribute_values_text_check',
      sql`btrim(${t.valueText}) <> ''`,
    ),
    check(
      'product_attribute_values_scope_check',
      sql`${t.scope} = 'PRODUCT_SPECIFICATION'`,
    ),
    foreignKey({
      name: 'product_attribute_values_attribute_fk',
      columns: [t.attributeId, t.inputType, t.scope],
      foreignColumns: [
        catalogAttributeDefinitions.id,
        catalogAttributeDefinitions.inputType,
        catalogAttributeDefinitions.scope,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'product_attribute_values_option_fk',
      columns: [t.optionId, t.attributeId],
      foreignColumns: [
        catalogAttributeOptions.id,
        catalogAttributeOptions.attributeId,
      ],
    }).onDelete('restrict'),
    index('product_attribute_values_filter_idx').on(t.attributeId, t.optionId),
  ],
);

/** The axes a product varies on (colour, size...), in display order. */
export const catalogProductVariantAxes = catalogSchema.table(
  'product_variant_axes',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    attributeId: uuid('attribute_id').notNull(),
    /** Always a variant option: specifications are never axes. */
    scope: text('scope').notNull().default('VARIANT_OPTION'),
    position: integer('position').notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: 'product_variant_axes_pk',
      columns: [t.productId, t.attributeId],
    }),
    check(
      'product_variant_axes_scope_check',
      sql`${t.scope} = 'VARIANT_OPTION'`,
    ),
    foreignKey({
      name: 'product_variant_axes_attribute_fk',
      columns: [t.attributeId, t.scope],
      foreignColumns: [
        catalogAttributeDefinitions.id,
        catalogAttributeDefinitions.scope,
      ],
    }).onDelete('restrict'),
  ],
);

/** The purchasable unit. Deleted variants keep their SKU, which is never reused. */
export const catalogProductVariants = catalogSchema.table(
  'product_variants',
  {
    id: id(),
    code: code(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'restrict' }),
    sku: text('sku').notNull(),
    barcode: text('barcode'),
    /**
     * `attributeId:optionId` pairs sorted by attribute id and joined with `,`;
     * empty for a product without axes. Checked against the value rows.
     */
    combinationKey: text('combination_key').notNull().default(''),
    status: text('status').$type<CatalogStatus>().notNull().default('ACTIVE'),
    isDefault: boolean('is_default').notNull().default(false),
    position: integer('position').notNull().default(0),
    weightGrams: integer('weight_grams'),
    lengthMm: integer('length_mm'),
    widthMm: integer('width_mm'),
    heightMm: integer('height_mm'),
    orderMinimumQuantity: integer('order_minimum_quantity')
      .notNull()
      .default(1),
    orderMaximumQuantity: integer('order_maximum_quantity')
      .notNull()
      .default(10000),
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    unique('product_variants_code_uq').on(t.code),
    unique('product_variants_id_product_uq').on(t.id, t.productId),
    uniqueIndex('product_variants_sku_uq').on(sql`upper(${t.sku})`),
    uniqueIndex('product_variants_combination_uq')
      .on(t.productId, t.combinationKey)
      .where(sql`${t.deletedAt} is null`),
    uniqueIndex('product_variants_default_uq')
      .on(t.productId)
      .where(sql`${t.isDefault} and ${t.deletedAt} is null`),
    check(
      'product_variants_sku_check',
      sql`${t.sku} <> '' and ${t.sku} = btrim(${t.sku})`,
    ),
    uniqueIndex('product_variants_barcode_uq')
      .on(t.barcode)
      .where(sql`${t.barcode} is not null and ${t.deletedAt} is null`),
    check(
      'product_variants_status_check',
      sql`${t.status} in ('ACTIVE', 'INACTIVE')`,
    ),
    check('product_variants_weight_check', sql`${t.weightGrams} >= 0`),
    check(
      'product_variants_dimensions_check',
      sql`${t.lengthMm} > 0 and ${t.widthMm} > 0 and ${t.heightMm} > 0`,
    ),
    check(
      'product_variants_order_quantity_check',
      sql`${t.orderMinimumQuantity} >= 1 and ${t.orderMaximumQuantity} >= ${t.orderMinimumQuantity}`,
    ),
    index('product_variants_product_idx').on(t.productId, t.position),
  ],
);

export const catalogVariantAttributeValues = catalogSchema.table(
  'variant_attribute_values',
  {
    variantId: uuid('variant_id').notNull(),
    productId: uuid('product_id').notNull(),
    attributeId: uuid('attribute_id').notNull(),
    optionId: uuid('option_id').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'variant_attribute_values_pk',
      columns: [t.variantId, t.attributeId],
    }),
    foreignKey({
      name: 'variant_attribute_values_variant_fk',
      columns: [t.variantId, t.productId],
      foreignColumns: [
        catalogProductVariants.id,
        catalogProductVariants.productId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'variant_attribute_values_axis_fk',
      columns: [t.productId, t.attributeId],
      foreignColumns: [
        catalogProductVariantAxes.productId,
        catalogProductVariantAxes.attributeId,
      ],
    }),
    foreignKey({
      name: 'variant_attribute_values_option_fk',
      columns: [t.optionId, t.attributeId],
      foreignColumns: [
        catalogAttributeOptions.id,
        catalogAttributeOptions.attributeId,
      ],
    }).onDelete('restrict'),
    index('variant_attribute_values_option_idx').on(t.optionId),
  ],
);

export const catalogVariantPrices = catalogSchema.table(
  'variant_prices',
  {
    variantId: uuid('variant_id')
      .primaryKey()
      .references(() => catalogProductVariants.id, { onDelete: 'cascade' }),
    regularPrice: money('regular_price').notNull(),
    salePrice: money('sale_price'),
    /** Private: never selected for a public response. */
    costPrice: money('cost_price'),
    currency: text('currency').notNull().default('BDT'),
    /** The sale runs from the start (inclusive) to the end (exclusive). */
    saleStartAt: tstz('sale_start_at'),
    saleEndAt: tstz('sale_end_at'),
    ...timestamps,
  },
  (t) => [
    check('variant_prices_regular_check', sql`${t.regularPrice} >= 0`),
    check('variant_prices_sale_check', sql`${t.salePrice} >= 0`),
    check(
      'variant_prices_sale_regular_check',
      sql`${t.salePrice} <= ${t.regularPrice}`,
    ),
    check('variant_prices_cost_check', sql`${t.costPrice} >= 0`),
    check('variant_prices_currency_check', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      'variant_prices_sale_window_check',
      sql`${t.saleEndAt} > ${t.saleStartAt}`,
    ),
    check(
      'variant_prices_sale_dates_check',
      sql`${t.salePrice} is not null or (${t.saleStartAt} is null and ${t.saleEndAt} is null)`,
    ),
    index('variant_prices_regular_price_idx').on(t.regularPrice),
  ],
);

/** Warehouses. One default exists (migration `0014`); only it is used now. */
export const catalogInventoryLocations = catalogSchema.table(
  'inventory_locations',
  {
    id: id(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique('inventory_locations_key_uq').on(t.key),
    uniqueIndex('inventory_locations_default_uq')
      .on(t.isDefault)
      .where(sql`${t.isDefault}`),
  ],
);

/** A variant's stock at one location. No row means none. */
export const catalogInventoryLevels = catalogSchema.table(
  'inventory_levels',
  {
    variantId: uuid('variant_id')
      .notNull()
      .references(() => catalogProductVariants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => catalogInventoryLocations.id, { onDelete: 'restrict' }),
    onHandQty: integer('on_hand_qty').notNull().default(0),
    reservedQty: integer('reserved_qty').notNull().default(0),
    safetyStockQty: integer('safety_stock_qty').notNull().default(0),
    /** Computed by the database; negative when more is promised than free. */
    availableQty: integer('available_qty').generatedAlwaysAs(
      sql`on_hand_qty - reserved_qty - safety_stock_qty`,
    ),
    lowStockThreshold: integer('low_stock_threshold'),
    allowBackorder: boolean('allow_backorder').notNull().default(false),
    /** How far below zero backorders may go; null for no limit. */
    backorderLimit: integer('backorder_limit'),
    ...timestamps,
  },
  (t) => [
    primaryKey({
      name: 'inventory_levels_pk',
      columns: [t.variantId, t.locationId],
    }),
    check('inventory_levels_on_hand_check', sql`${t.onHandQty} >= 0`),
    check('inventory_levels_reserved_check', sql`${t.reservedQty} >= 0`),
    check('inventory_levels_safety_check', sql`${t.safetyStockQty} >= 0`),
    check('inventory_levels_threshold_check', sql`${t.lowStockThreshold} >= 0`),
    check('inventory_levels_backorder_check', sql`${t.backorderLimit} >= 0`),
  ],
);

/** Stock held for a checkout or an order. */
export const catalogStockReservations = catalogSchema.table(
  'stock_reservations',
  {
    id: id(),
    code: code(),
    /** The caller's idempotency key, such as a checkout or order number. */
    reference: text('reference').notNull(),
    /** Of the items asked for, so a reused reference cannot change them. */
    requestHash: text('request_hash').notNull(),
    status: text('status').$type<ReservationStatus>().notNull(),
    expiresAt: tstz('expires_at'),
    orderId: integer('order_id').references(() => orders.orderId, {
      onDelete: 'restrict',
    }),
    ...timestamps,
  },
  (t) => [
    unique('stock_reservations_code_uq').on(t.code),
    unique('stock_reservations_reference_uq').on(t.reference),
    check(
      'stock_reservations_status_check',
      sql`${t.status} in ('PENDING', 'CONFIRMED', 'CONSUMED', 'RELEASED', 'EXPIRED')`,
    ),
    check(
      'stock_reservations_expiry_check',
      sql`(${t.status} <> 'PENDING' or ${t.expiresAt} is not null) and (${t.status} <> 'CONFIRMED' or ${t.expiresAt} is null)`,
    ),
    index('stock_reservations_due_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'PENDING'`),
    index('stock_reservations_order_idx').on(t.orderId),
  ],
);

export const catalogStockReservationItems = catalogSchema.table(
  'stock_reservation_items',
  {
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => catalogStockReservations.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => catalogProductVariants.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => catalogInventoryLocations.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'stock_reservation_items_pk',
      columns: [t.reservationId, t.variantId, t.locationId],
    }),
    check('stock_reservation_items_quantity_check', sql`${t.quantity} > 0`),
    index('stock_reservation_items_variant_idx').on(t.variantId),
  ],
);

/**
 * Every change to a level, with the balances after it. Append-only: a trigger
 * refuses updates and deletes.
 */
export const catalogInventoryMovements = catalogSchema.table(
  'inventory_movements',
  {
    id: id(),
    /** Orders movements that share a time. */
    sequence: bigint('sequence', {
      mode: 'number',
    }).generatedAlwaysAsIdentity(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => catalogProductVariants.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => catalogInventoryLocations.id, { onDelete: 'restrict' }),
    type: text('type').$type<InventoryMovementType>().notNull(),
    onHandDelta: integer('on_hand_delta').notNull().default(0),
    reservedDelta: integer('reserved_delta').notNull().default(0),
    safetyStockDelta: integer('safety_stock_delta').notNull().default(0),
    onHandAfter: integer('on_hand_after').notNull(),
    reservedAfter: integer('reserved_after').notNull(),
    safetyStockAfter: integer('safety_stock_after').notNull(),
    reservationId: uuid('reservation_id').references(
      () => catalogStockReservations.id,
      { onDelete: 'restrict' },
    ),
    orderId: integer('order_id').references(() => orders.orderId, {
      onDelete: 'restrict',
    }),
    /** The customer id of who did it; null for the system. */
    actorCustomerId: integer('actor_customer_id'),
    note: text('note'),
    /** The admin's request id, so a repeated adjustment applies once. */
    requestKey: text('request_key'),
    requestHash: text('request_hash'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    check(
      'inventory_movements_type_check',
      sql`${t.type} in ('RECEIPT', 'RETURN', 'ADJUSTMENT', 'COUNT', 'SAFETY_STOCK', 'RESERVE', 'RELEASE', 'EXPIRE', 'FULFILL')`,
    ),
    uniqueIndex('inventory_movements_request_uq')
      .on(t.requestKey, t.variantId, t.locationId)
      .where(sql`${t.requestKey} is not null`),
    index('inventory_movements_variant_idx').on(t.variantId, t.sequence),
    index('inventory_movements_reservation_idx').on(t.reservationId),
    index('inventory_movements_order_idx').on(t.orderId),
  ],
);

/**
 * The gallery, in `displayOrder`. A `variantId` marks a picture of that variant
 * only. The product has at most one primary picture among those without a
 * variant, and each variant at most one of its own.
 */
export const catalogProductMedia = catalogSchema.table(
  'product_media',
  {
    id: id(),
    code: code(),
    productId: uuid('product_id')
      .notNull()
      .references(() => catalogProducts.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id'),
    url: text('url').notNull(),
    thumbUrl: text('thumb_url'),
    fullSizeUrl: text('full_size_url'),
    altText: text('alt_text'),
    title: text('title'),
    isPrimary: boolean('is_primary').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique('product_media_code_uq').on(t.code),
    foreignKey({
      name: 'product_media_variant_fk',
      columns: [t.variantId, t.productId],
      foreignColumns: [
        catalogProductVariants.id,
        catalogProductVariants.productId,
      ],
    }).onDelete('cascade'),
    index('product_media_product_idx').on(t.productId, t.displayOrder),
    index('product_media_variant_idx').on(t.variantId),
    uniqueIndex('product_media_primary_uq')
      .on(t.productId)
      .where(sql`${t.isPrimary} and ${t.variantId} is null`),
    uniqueIndex('product_media_variant_primary_uq')
      .on(t.variantId)
      .where(sql`${t.isPrimary}`),
  ],
);
