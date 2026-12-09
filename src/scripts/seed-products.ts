import { pathToFileURL } from 'node:url';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { and, count, eq, isNull, ne } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { AppConfig } from '../config/configuration.js';
import { DATABASE } from '../database/database.constants.js';
import type { Database } from '../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../database/id-sequence.service.js';
import {
  categories,
  manufacturers,
  productCombinations,
  products,
} from '../database/schema/catalog.js';
import { discounts } from '../database/schema/discount.js';
import { orders } from '../database/schema/order.js';
import { shippingMethods, shippingRates } from '../database/schema/shipping.js';
import { attributeValueKey } from '../modules/catalog/attribute-key.js';
import { productIntegrityErrors } from '../modules/catalog/product-integrity.js';
import { Category } from '../modules/catalog/schemas/category.schema.js';
import { Manufacturer } from '../modules/catalog/schemas/manufacturer.schema.js';
import {
  AttributeControlType,
  Product,
  type ProductAttributeCombination,
} from '../modules/catalog/schemas/product.schema.js';
import {
  DiscountLimitation,
  DiscountType,
} from '../modules/discount/discount-type.js';
import { Discount } from '../modules/discount/schemas/discount.schema.js';
import { ShippingMethod } from '../modules/shipping/schemas/shipping-method.schema.js';
import { ShippingRate } from '../modules/shipping/schemas/shipping-rate.schema.js';
import { seedRefusal } from './seed-guard.js';

type SeedManufacturer = Pick<
  Manufacturer,
  'manufacturerId' | 'name' | 'seName' | 'pictureUrl'
>;
type SeedCategory = Partial<Category> &
  Pick<Category, 'categoryId' | 'name' | 'seName' | 'parentCategoryId'>;
/**
 * Seed products may leave out anything the schema has a default for.
 * Combination keys are set from their values when the product is validated.
 */
type SeedProduct = Partial<Omit<Product, 'combinations'>> &
  Pick<Product, 'productId' | 'seName' | 'name' | 'price'> & {
    combinations?: Omit<ProductAttributeCombination, 'attributesKey'>[];
  };

/** Placeholder pictures. `.png`, because the default SVG cannot be shown by Flutter. */
const PICTURE_BASE = 'https://placehold.co';
const picture = (
  pictureId: number,
  label: string,
  color: string,
  displayOrder: number,
) => ({
  pictureId,
  imageUrl: `${PICTURE_BASE}/600x600/${color}/333.png?text=${encodeURIComponent(label)}`,
  thumbImageUrl: `${PICTURE_BASE}/150x150/${color}/333.png?text=${encodeURIComponent(label)}`,
  fullSizeImageUrl: `${PICTURE_BASE}/1200x1200/${color}/333.png?text=${encodeURIComponent(label)}`,
  title: label,
  alternateText: label,
  displayOrder,
});

const MANUFACTURERS: SeedManufacturer[] = [
  { manufacturerId: 1, name: 'Bata', seName: 'bata', pictureUrl: null },
  { manufacturerId: 2, name: 'Matador', seName: 'matador', pictureUrl: null },
];

/** Footwear, and stationery with notebooks and erasers under it. */
const CATEGORIES: SeedCategory[] = [
  {
    categoryId: 1,
    name: 'Footwear',
    seName: 'footwear',
    parentCategoryId: null,
    displayOrder: 1,
  },
  {
    categoryId: 2,
    name: 'Stationery',
    seName: 'stationery',
    parentCategoryId: null,
    displayOrder: 0,
    showOnHomepage: true,
  },
  {
    categoryId: 3,
    name: 'Notebooks',
    seName: 'notebooks',
    parentCategoryId: 2,
    displayOrder: 0,
  },
  {
    categoryId: 4,
    name: 'Erasers',
    seName: 'erasers',
    parentCategoryId: 2,
    displayOrder: 1,
  },
];

/** Size × color, each with its own SKU and stock; green XL is sold out. */
const SNEAKER_STOCK: Record<string, number> = {
  'M-Red': 5,
  'M-Green': 3,
  'M-White': 7,
  'L-Red': 4,
  'L-Green': 6,
  'L-White': 2,
  'XL-Red': 8,
  'XL-Green': 0,
  'XL-White': 1,
};
const SIZES = [
  { valueId: 11, name: 'M' },
  { valueId: 12, name: 'L' },
  { valueId: 13, name: 'XL' },
];
const COLORS = [
  { valueId: 21, name: 'Red', colorRgb: '#d32f2f', pictureId: 2 },
  { valueId: 22, name: 'Green', colorRgb: '#388e3c', pictureId: 3 },
  { valueId: 23, name: 'White', colorRgb: '#ffffff', pictureId: 1 },
];

const PRODUCTS: SeedProduct[] = [
  {
    productId: 1001,
    seName: 'classic-canvas-sneaker',
    name: 'Classic Canvas Sneaker',
    shortDescription: 'Lightweight everyday sneaker',
    fullDescription:
      '<p>Breathable canvas upper, cushioned insole and a rubber sole that grips.</p>',
    sku: 'SNK',
    price: 1450,
    oldPrice: 1800,
    orderMinimumQuantity: 1,
    orderMaximumQuantity: 10,
    isFreeShipping: true,
    deliveryDate: '2-3 days',
    pictures: [
      picture(1, 'Sneaker White', 'f5f5f5', 0),
      picture(2, 'Sneaker Red', 'ef9a9a', 1),
      picture(3, 'Sneaker Green', 'a5d6a7', 2),
    ],
    manufacturerIds: [1],
    categoryIds: [1],
    showOnHomepage: true,
    specifications: [
      { name: 'Material', value: 'Canvas', displayOrder: 0 },
      { name: 'Sole', value: 'Rubber', displayOrder: 1 },
      { name: 'Closure', value: 'Lace-up', displayOrder: 2 },
    ],
    tags: ['casual', 'Back to School'],
    attributes: [
      {
        attributeId: 1,
        name: 'Size',
        controlType: AttributeControlType.RadioList,
        isRequired: true,
        displayOrder: 0,
        values: SIZES.map((size, index) => ({
          ...size,
          colorRgb: null,
          priceAdjustment: size.name === 'XL' ? 100 : 0,
          isPreSelected: size.name === 'M',
          pictureId: null,
          displayOrder: index,
        })),
      },
      {
        attributeId: 2,
        name: 'Color',
        controlType: AttributeControlType.ColorSquares,
        isRequired: true,
        displayOrder: 1,
        values: COLORS.map((color, index) => ({
          ...color,
          priceAdjustment: 0,
          isPreSelected: color.name === 'White',
          displayOrder: index,
        })),
      },
    ],
    combinations: SIZES.flatMap((size) =>
      COLORS.map((color) => ({
        attributes: [
          { attributeId: 1, valueId: size.valueId },
          { attributeId: 2, valueId: color.valueId },
        ],
        sku: `SNK-${color.name.slice(0, 3).toUpperCase()}-${size.name}`,
        stockQuantity: SNEAKER_STOCK[`${size.name}-${color.name}`],
        overriddenPrice: null,
        overriddenOldPrice: null,
        pictureId: null,
      })),
    ),
  },
  {
    productId: 1002,
    seName: 'a5-spiral-notebook',
    name: 'A5 Spiral Notebook',
    shortDescription: 'Ruled A5 notebook with a sturdy spiral binding',
    fullDescription:
      '<p>80 GSM ruled paper, laminated cover and a double-wire spiral.</p>',
    sku: 'NB-A5',
    price: 120,
    oldPrice: null,
    stockQuantity: 250,
    orderMinimumQuantity: 1,
    orderMaximumQuantity: 100,
    isFreeShipping: false,
    deliveryDate: '1-2 days',
    pictures: [picture(1, 'A5 Notebook', 'bbdefb', 0)],
    manufacturerIds: [2],
    categoryIds: [3],
    showOnHomepage: true,
    markAsNew: true,
    specifications: [
      { name: 'Size', value: 'A5 (148 × 210 mm)', displayOrder: 0 },
      { name: 'Paper', value: '80 GSM, ruled', displayOrder: 1 },
    ],
    tags: ['school', 'office'],
    attributes: [
      {
        attributeId: 1,
        name: 'Pages',
        controlType: AttributeControlType.RadioList,
        isRequired: true,
        displayOrder: 0,
        values: [
          {
            valueId: 11,
            name: '100 pages',
            colorRgb: null,
            priceAdjustment: 0,
            isPreSelected: true,
            pictureId: null,
            displayOrder: 0,
          },
          {
            valueId: 12,
            name: '200 pages',
            colorRgb: null,
            priceAdjustment: 40,
            isPreSelected: false,
            pictureId: null,
            displayOrder: 1,
          },
        ],
      },
    ],
    combinations: [],
  },
  {
    productId: 1003,
    seName: 'dust-free-eraser',
    name: 'Dust-Free Eraser',
    shortDescription: 'Soft eraser that leaves no dust',
    fullDescription: '<p>Erases pencil cleanly without tearing the paper.</p>',
    sku: 'ER-DF',
    price: 15,
    oldPrice: 20,
    stockQuantity: 500,
    orderMinimumQuantity: 1,
    orderMaximumQuantity: 50,
    isFreeShipping: false,
    deliveryDate: '1-2 days',
    pictures: [picture(1, 'Eraser', 'fff9c4', 0)],
    manufacturerIds: [2],
    categoryIds: [4],
    specifications: [{ name: 'Material', value: 'PVC-free', displayOrder: 0 }],
    tags: ['school'],
    attributes: [],
    combinations: [],
  },
];

type SeedShippingMethod = Pick<
  ShippingMethod,
  'shippingMethodId' | 'name' | 'description' | 'displayOrder' | 'active'
>;
type SeedShippingRate = Pick<
  ShippingRate,
  'shippingRateId' | 'shippingMethodId' | 'districtId' | 'cityId' | 'rate'
>;

/** Dhaka is district 14 in the directory seed (`npm run db:seed:directory`). */
const DHAKA = 14;

const SHIPPING_METHODS: SeedShippingMethod[] = [
  {
    shippingMethodId: 1,
    name: 'Standard delivery',
    description: '2 to 4 days',
    displayOrder: 0,
    active: true,
  },
  {
    shippingMethodId: 2,
    name: 'Express delivery',
    description: 'Next day, inside Dhaka only',
    displayOrder: 1,
    active: true,
  },
];

/** Standard: 60 inside Dhaka, 120 elsewhere. Express: 150, Dhaka only. */
const SHIPPING_RATES: SeedShippingRate[] = [
  {
    shippingRateId: 1,
    shippingMethodId: 1,
    districtId: null,
    cityId: null,
    rate: 120,
  },
  {
    shippingRateId: 2,
    shippingMethodId: 1,
    districtId: DHAKA,
    cityId: null,
    rate: 60,
  },
  {
    shippingRateId: 3,
    shippingMethodId: 2,
    districtId: DHAKA,
    cityId: null,
    rate: 150,
  },
];

/** Seed discounts may leave out anything the schema has a default for. */
type SeedDiscount = Partial<Discount> &
  Pick<Discount, 'discountId' | 'name' | 'discountType'>;

/**
 * 10% off notebooks for everyone; tk 100 off a first order of tk 1,000 or
 * more with WELCOME100; free delivery on orders of tk 2,000 or more with
 * FREESHIP, for the first 100 orders.
 */
const DISCOUNTS: SeedDiscount[] = [
  {
    discountId: 1,
    name: '10% off notebooks',
    discountType: DiscountType.AssignedToCategories,
    usePercentage: true,
    discountPercentage: 10,
    categoryIds: [3],
  },
  {
    discountId: 2,
    name: 'Welcome tk 100 off',
    discountType: DiscountType.AssignedToOrderSubTotal,
    discountAmount: 100,
    requiresCouponCode: true,
    couponCode: 'WELCOME100',
    minimumSubTotal: 1000,
    discountLimitation: DiscountLimitation.NTimesPerCustomer,
    limitationTimes: 1,
  },
  {
    discountId: 3,
    name: 'Free delivery over tk 2,000',
    discountType: DiscountType.AssignedToShipping,
    usePercentage: true,
    discountPercentage: 100,
    requiresCouponCode: true,
    couponCode: 'FREESHIP',
    minimumSubTotal: 2000,
    discountLimitation: DiscountLimitation.NTimesOnly,
    limitationTimes: 100,
  },
];

/**
 * Upserts rows by their numeric id: a row that exists has the given fields
 * replaced; fields left out keep their stored value (or the column default
 * on insert).
 */
async function upsertAll(
  db: Database,
  table: PgTable,
  idColumn: PgColumn,
  idField: string,
  rows: readonly Record<string, unknown>[],
  /** Set only when the row is new, e.g. a count the store keeps. */
  insertOnly: readonly string[] = [],
): Promise<void> {
  for (const row of rows) {
    const set = { ...row };
    delete set[idField];
    for (const field of insertOnly) delete set[field];
    await db
      .insert(table)
      .values(row as never)
      .onConflictDoUpdate({
        target: idColumn,
        set: Object.keys(set).length > 0 ? set : { [idField]: row[idField] },
      });
  }
}

/**
 * Upserts the products with their combinations, which are keyed by their
 * values and checked like any product an administrator saves.
 */
async function upsertProducts(db: Database): Promise<void> {
  for (const { combinations = [], ...product } of PRODUCTS) {
    const keyed = combinations.map((combination) => ({
      ...combination,
      attributesKey: attributeValueKey(combination.attributes),
    }));
    const errors = productIntegrityErrors({
      price: product.price,
      attributes: product.attributes ?? [],
      pictures: product.pictures ?? [],
      orderMinimumQuantity: product.orderMinimumQuantity ?? 1,
      orderMaximumQuantity: product.orderMaximumQuantity ?? 10000,
      combinations: keyed,
    });
    if (errors.length > 0) {
      throw new Error(
        `Seed product ${product.productId}: ${errors.join('; ')}`,
      );
    }
    await upsertAll(db, products, products.productId, 'productId', [product]);
    await db
      .delete(productCombinations)
      .where(eq(productCombinations.productId, product.productId));
    if (keyed.length > 0) {
      await db.insert(productCombinations).values(
        keyed.map((combination, position) => ({
          productId: product.productId,
          position,
          ...combination,
        })),
      );
    }
  }
}

/**
 * Coupon codes are unique, so a seeded discount whose code another
 * discount has (one an administrator made) is left out rather than
 * overwriting that discount. Returns the discounts to upsert.
 */
async function withFreeCouponCodes(
  db: Database,
  logger: Logger,
): Promise<SeedDiscount[]> {
  const free: SeedDiscount[] = [];
  for (const discount of DISCOUNTS) {
    let taken = false;
    if (discount.couponCode) {
      const [other] = await db
        .select({ value: count() })
        .from(discounts)
        .where(
          and(
            eq(discounts.couponCode, discount.couponCode),
            ne(discounts.discountId, discount.discountId),
          ),
        );
      taken = other.value > 0;
    }
    if (taken) {
      logger.warn(
        `Skipped discount ${discount.discountId}: another discount has the coupon code ${discount.couponCode}`,
      );
    } else {
      free.push(discount);
    }
  }
  return free;
}

/**
 * A method has one rate per place (a unique constraint), so a rate an
 * administrator added for a seeded place would block the seeded one: remove
 * it first.
 */
async function clearSeededPlaces(db: Database): Promise<void> {
  for (const {
    shippingRateId,
    shippingMethodId,
    districtId,
    cityId,
  } of SHIPPING_RATES) {
    await db
      .delete(shippingRates)
      .where(
        and(
          eq(shippingRates.shippingMethodId, shippingMethodId),
          districtId === null
            ? isNull(shippingRates.districtId)
            : eq(shippingRates.districtId, districtId),
          cityId === null
            ? isNull(shippingRates.cityId)
            : eq(shippingRates.cityId, cityId),
          ne(shippingRates.shippingRateId, shippingRateId),
        ),
      );
  }
}

/** Writes the seed data. Exported for the tests; run it through `npm run db:seed`. */
export async function applySeed(
  db: Database,
  ids: IdSequenceService,
  logger: Logger,
): Promise<void> {
  await upsertAll(
    db,
    categories,
    categories.categoryId,
    'categoryId',
    CATEGORIES,
  );
  await upsertAll(
    db,
    manufacturers,
    manufacturers.manufacturerId,
    'manufacturerId',
    MANUFACTURERS,
  );
  await upsertProducts(db);
  await upsertAll(
    db,
    shippingMethods,
    shippingMethods.shippingMethodId,
    'shippingMethodId',
    SHIPPING_METHODS,
  );
  await clearSeededPlaces(db);
  await upsertAll(
    db,
    shippingRates,
    shippingRates.shippingRateId,
    'shippingRateId',
    SHIPPING_RATES,
  );
  const freeDiscounts = await withFreeCouponCodes(db, logger);
  // Uses of a seeded discount stay counted across re-runs.
  await upsertAll(
    db,
    discounts,
    discounts.discountId,
    'discountId',
    freeDiscounts,
    ['usageCount'],
  );

  // Ids the admin API hands out next must not collide with the seeded ones.
  const highest = (values: number[]) => Math.max(...values);
  await ids.ensureAtLeast(
    ID_SEQUENCES.CATEGORY,
    highest(CATEGORIES.map((category) => category.categoryId)),
  );
  await ids.ensureAtLeast(
    ID_SEQUENCES.MANUFACTURER,
    highest(MANUFACTURERS.map((manufacturer) => manufacturer.manufacturerId)),
  );
  await ids.ensureAtLeast(
    ID_SEQUENCES.PRODUCT,
    highest(PRODUCTS.map((product) => product.productId)),
  );
  await ids.ensureAtLeast(
    ID_SEQUENCES.SHIPPING_METHOD,
    highest(SHIPPING_METHODS.map((method) => method.shippingMethodId)),
  );
  await ids.ensureAtLeast(
    ID_SEQUENCES.SHIPPING_RATE,
    highest(SHIPPING_RATES.map((rate) => rate.shippingRateId)),
  );
  await ids.ensureAtLeast(
    ID_SEQUENCES.DISCOUNT,
    highest(DISCOUNTS.map((discount) => discount.discountId)),
  );

  logger.log(
    `Seeded ${CATEGORIES.length} categories, ${MANUFACTURERS.length} manufacturers, ${PRODUCTS.length} products (${PRODUCTS.map((product) => product.productId).join(', ')}), ${SHIPPING_METHODS.length} shipping methods, ${SHIPPING_RATES.length} shipping rates and ${freeDiscounts.length} discounts (coupon codes ${freeDiscounts.flatMap((discount) => discount.couponCode ?? []).join(', ')})`,
  );
}

/**
 * Loads sample categories, brands, products, shipping and discounts for
 * development: a sneaker with sizes, colors and per-combination stock, a
 * notebook without combinations, an eraser without attributes, standard and
 * express delivery with Dhaka rates, and the discounts in `DISCOUNTS`. Safe
 * to re-run: rows are matched by id and replaced field by field, and the id
 * sequences are moved past the seeded ids. It would overwrite products
 * 1001-1003, categories 1-4, brands 1-2, shipping methods 1-2 and their
 * rates, and discounts 1-3, so it refuses (see `seedRefusal`) a database
 * with orders, always; a production one (NODE_ENV or VERCEL_ENV) unless run
 * with `--force`; and a PostgreSQL on another machine unless run with
 * `--allow-remote`. Run migrations first (`npm run db:migrate`), then
 * `npm run build && npm run db:seed`, adding flags after `--`.
 */
async function seedProducts(): Promise<void> {
  const logger = new Logger('SeedProducts');
  // Loaded here, not at the top: the module reads the environment when imported.
  const { AppModule } = await import('../app.module.js');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
    const db = app.get<Database>(DATABASE, { strict: false });

    const { isProduction, vercelEnv } = config.get('app', { infer: true });
    const [orderCount] = await db.select({ value: count() }).from(orders);
    const refusal = seedRefusal(
      {
        isProduction,
        vercelEnv,
        databaseUrl: config.get('database.url', { infer: true }),
        hasOrders: orderCount.value > 0,
      },
      {
        force: process.argv.includes('--force'),
        allowRemote: process.argv.includes('--allow-remote'),
      },
    );
    if (refusal) {
      logger.error(refusal);
      process.exitCode = 1;
      return;
    }

    await applySeed(db, new IdSequenceService(db), logger);
  } finally {
    await app.close();
  }
}

// Run only as a script, not when the tests import `applySeed`.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  seedProducts().catch((error: unknown) => {
    new Logger('SeedProducts').error(
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  });
}
