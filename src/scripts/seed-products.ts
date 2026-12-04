import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AppModule } from '../app.module.js';
import { Manufacturer } from '../modules/catalog/schemas/manufacturer.schema.js';
import {
  AttributeControlType,
  Product,
} from '../modules/catalog/schemas/product.schema.js';

type SeedManufacturer = Pick<
  Manufacturer,
  'manufacturerId' | 'name' | 'seName' | 'pictureUrl'
>;
/** Seed products may leave out anything the schema has a default for. */
type SeedProduct = Partial<Product> &
  Pick<Product, 'productId' | 'seName' | 'name' | 'price'>;

const PICTURE_BASE = 'https://placehold.co';
const picture = (
  pictureId: number,
  label: string,
  color: string,
  displayOrder: number,
) => ({
  pictureId,
  imageUrl: `${PICTURE_BASE}/600x600/${color}/333?text=${encodeURIComponent(label)}`,
  thumbImageUrl: `${PICTURE_BASE}/150x150/${color}/333?text=${encodeURIComponent(label)}`,
  fullSizeImageUrl: `${PICTURE_BASE}/1200x1200/${color}/333?text=${encodeURIComponent(label)}`,
  title: label,
  alternateText: label,
  displayOrder,
});

const MANUFACTURERS: SeedManufacturer[] = [
  { manufacturerId: 1, name: 'Bata', seName: 'bata', pictureUrl: null },
  { manufacturerId: 2, name: 'Matador', seName: 'matador', pictureUrl: null },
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
];

/**
 * Upserts a model's documents by their numeric id. Each document is built
 * and validated through the schema first, so stored documents carry every
 * default (lean reads do not apply defaults).
 */
async function upsertAll(
  model: Model<unknown>,
  idField: string,
  documents: readonly object[],
): Promise<void> {
  for (const data of documents) {
    const document = new model(data);
    await document.validate();
    const fields = document.toObject<Record<string, unknown>>();
    delete fields._id;
    delete fields.createdAt;
    delete fields.updatedAt;
    await model
      .updateOne(
        { [idField]: fields[idField] },
        { $set: fields },
        { upsert: true },
      )
      .exec();
  }
}

/**
 * Loads sample brands and products for development: a sneaker with sizes,
 * colors and per-combination stock, and a notebook without combinations.
 * Safe to re-run: documents are matched by id and replaced field by field.
 * Run with `npm run build && npm run db:seed`.
 */
async function seedProducts(): Promise<void> {
  const logger = new Logger('SeedProducts');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const model = (name: string) =>
      app.get<Model<unknown>>(getModelToken(name), { strict: false });

    await upsertAll(model(Manufacturer.name), 'manufacturerId', MANUFACTURERS);
    await upsertAll(model(Product.name), 'productId', PRODUCTS);

    logger.log(
      `Seeded ${MANUFACTURERS.length} manufacturers and ${PRODUCTS.length} products: ${PRODUCTS.map((product) => product.productId).join(', ')}`,
    );
  } finally {
    await app.close();
  }
}

seedProducts().catch((error: unknown) => {
  new Logger('SeedProducts').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
