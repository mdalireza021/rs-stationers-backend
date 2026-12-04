import { attributeValueKey } from '../../src/modules/catalog/attribute-key.js';
import type { Category } from '../../src/modules/catalog/schemas/category.schema.js';
import type { Manufacturer } from '../../src/modules/catalog/schemas/manufacturer.schema.js';
import {
  AttributeControlType,
  type Product,
  type ProductAttributeValue,
  type ProductPicture,
} from '../../src/modules/catalog/schemas/product.schema.js';

/** Products as stored, with every default filled in, for tests. */

/** A copy of `item` without `keys`, e.g. a stored product as an admin input. */
export function without<T extends object, K extends keyof T>(
  item: T,
  ...keys: K[]
): Omit<T, K> {
  const copy: Partial<T> = { ...item };
  for (const key of keys) delete copy[key];
  return copy as Omit<T, K>;
}

const picture = (pictureId: number, name: string): ProductPicture => ({
  pictureId,
  imageUrl: `https://cdn.test/${name}.jpg`,
  thumbImageUrl: null,
  fullSizeImageUrl: `https://cdn.test/${name}-full.jpg`,
  title: name,
  alternateText: null,
  displayOrder: pictureId,
});

const value = (
  valueId: number,
  name: string,
  change: Partial<ProductAttributeValue> = {},
): ProductAttributeValue => ({
  valueId,
  name,
  colorRgb: null,
  priceAdjustment: 0,
  isPreSelected: false,
  pictureId: null,
  displayOrder: valueId,
  ...change,
});

/** Stock per size (11 M, 12 L, 13 XL) and color (21 red, 22 green, 23 white). */
const SNEAKER_STOCK: Record<string, number> = {
  '11:21': 5,
  '11:22': 3,
  '11:23': 7,
  '12:21': 4,
  '12:22': 6,
  '12:23': 2,
  '13:21': 8,
  '13:22': 0,
  // 13:23 (XL white) is not sold: no combination.
};

/**
 * A sneaker sold in size × color combinations. XL costs 100 more, L red has
 * an overridden price, gift wrap is an optional extra no combination covers.
 * M and white are pre-selected.
 */
export const sneaker = (change: Partial<Product> = {}): Product => ({
  productId: 1001,
  seName: 'classic-canvas-sneaker',
  published: true,
  name: 'Classic Canvas Sneaker',
  shortDescription: 'Lightweight everyday sneaker',
  fullDescription: '<p>Canvas upper.</p>',
  sku: 'SNK',
  price: 1450,
  oldPrice: 1800,
  stockQuantity: 0,
  orderMinimumQuantity: 1,
  orderMaximumQuantity: 10,
  disableBuyButton: false,
  isFreeShipping: true,
  deliveryDate: '2-3 days',
  pictures: [picture(3, 'green'), picture(1, 'white'), picture(2, 'red')],
  manufacturerIds: [5],
  categoryIds: [2],
  showOnHomepage: true,
  markAsNew: false,
  displayOrder: 1,
  deleted: false,
  specifications: [
    { name: 'Sole', value: 'Rubber', displayOrder: 1 },
    { name: 'Material', value: 'Canvas', displayOrder: 0 },
  ],
  tags: ['casual', 'Back to School'],
  attributes: [
    {
      attributeId: 2,
      name: 'Color',
      controlType: AttributeControlType.ColorSquares,
      isRequired: true,
      displayOrder: 1,
      values: [
        value(21, 'Red', { colorRgb: '#ff0000', pictureId: 2 }),
        value(22, 'Green', { colorRgb: '#00ff00', pictureId: 3 }),
        value(23, 'White', {
          colorRgb: '#ffffff',
          pictureId: 1,
          isPreSelected: true,
        }),
      ],
    },
    {
      attributeId: 1,
      name: 'Size',
      controlType: AttributeControlType.RadioList,
      isRequired: true,
      displayOrder: 0,
      values: [
        value(11, 'M', { isPreSelected: true }),
        value(12, 'L'),
        value(13, 'XL', { priceAdjustment: 100 }),
      ],
    },
    {
      attributeId: 3,
      name: 'Extras',
      controlType: AttributeControlType.Checkboxes,
      isRequired: false,
      displayOrder: 2,
      values: [
        value(31, 'Gift wrap', { priceAdjustment: 50 }),
        value(32, 'Spare laces', { priceAdjustment: 30 }),
      ],
    },
  ],
  combinations: Object.entries(SNEAKER_STOCK).map(([key, stockQuantity]) => {
    const [size, color] = key.split(':').map(Number);
    const isLargeRed = key === '12:21';
    const attributes = [
      { attributeId: 2, valueId: color },
      { attributeId: 1, valueId: size },
    ];
    return {
      attributes,
      attributesKey: attributeValueKey(attributes),
      sku: `SNK-${size}-${color}`,
      stockQuantity,
      overriddenPrice: isLargeRed ? 1300 : null,
      overriddenOldPrice: isLargeRed ? 1500 : null,
      pictureId: null,
    };
  }),
  ...change,
});

/** A notebook without combinations: stock on the product, 200 pages +40. */
export const notebook = (change: Partial<Product> = {}): Product => ({
  productId: 1002,
  seName: 'a5-spiral-notebook',
  published: true,
  name: 'A5 Spiral Notebook',
  shortDescription: null,
  fullDescription: null,
  sku: 'NB-A5',
  price: 120,
  oldPrice: null,
  stockQuantity: 250,
  orderMinimumQuantity: 2,
  orderMaximumQuantity: 100,
  disableBuyButton: false,
  isFreeShipping: false,
  deliveryDate: null,
  pictures: [],
  manufacturerIds: [],
  categoryIds: [4],
  showOnHomepage: true,
  markAsNew: true,
  displayOrder: 0,
  deleted: false,
  specifications: [],
  tags: [],
  attributes: [
    {
      attributeId: 1,
      name: 'Pages',
      controlType: AttributeControlType.RadioList,
      isRequired: true,
      displayOrder: 0,
      values: [
        value(11, '100 pages', { isPreSelected: true }),
        value(12, '200 pages', { priceAdjustment: 40 }),
      ],
    },
  ],
  combinations: [],
  ...change,
});

/** An eraser without attributes, from Matador. */
export const eraser = (change: Partial<Product> = {}): Product => ({
  productId: 1003,
  seName: 'dust-free-eraser',
  published: true,
  name: 'Dust-Free Eraser',
  shortDescription: 'Soft eraser that leaves no dust',
  fullDescription: null,
  sku: 'ER-DF',
  price: 15,
  oldPrice: 20,
  stockQuantity: 500,
  orderMinimumQuantity: 1,
  orderMaximumQuantity: 50,
  disableBuyButton: false,
  isFreeShipping: false,
  deliveryDate: null,
  pictures: [picture(1, 'eraser')],
  manufacturerIds: [6],
  categoryIds: [5],
  showOnHomepage: false,
  markAsNew: false,
  displayOrder: 0,
  deleted: false,
  specifications: [{ name: 'Material', value: 'Rubber', displayOrder: 0 }],
  tags: ['school'],
  attributes: [],
  combinations: [],
  ...change,
});

export const bata: Manufacturer = {
  manufacturerId: 5,
  name: 'Bata',
  seName: 'bata',
  description: null,
  pictureUrl: null,
  published: true,
  deleted: false,
  displayOrder: 0,
};

export const matador: Manufacturer = {
  manufacturerId: 6,
  name: 'Matador',
  seName: 'matador',
  description: '<p>Pens, erasers and more.</p>',
  pictureUrl: 'https://cdn.test/matador.png',
  published: true,
  deleted: false,
  displayOrder: 1,
};

const category = (
  categoryId: number,
  name: string,
  parentCategoryId: number | null,
  displayOrder: number,
  change: Partial<Category> = {},
): Category => ({
  categoryId,
  name,
  seName: name.toLowerCase().replace(/\s+/g, '-'),
  description: null,
  parentCategoryId,
  pictureUrl: null,
  published: true,
  deleted: false,
  displayOrder,
  showOnHomepage: false,
  includeInTopMenu: true,
  ...change,
});

/**
 * Stationery (notebooks, erasers and an unpublished archive whose
 * subcategory is hidden with it) and footwear, as stored.
 */
export const categories = (): Category[] => [
  category(1, 'Stationery', null, 0, { showOnHomepage: true }),
  category(2, 'Footwear', null, 1),
  category(4, 'Notebooks', 1, 0, { pictureUrl: 'https://cdn.test/nb.png' }),
  category(5, 'Erasers', 1, 1, { includeInTopMenu: false }),
  category(6, 'Archive', 1, 2, { published: false }),
  category(7, 'Old stock', 6, 0),
];
