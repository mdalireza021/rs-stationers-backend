import type { Manufacturer } from '../../src/modules/catalog/schemas/manufacturer.schema.js';
import {
  AttributeControlType,
  type Product,
  type ProductAttributeValue,
  type ProductPicture,
} from '../../src/modules/catalog/schemas/product.schema.js';

/** Products as stored, with every default filled in, for tests. */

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
    return {
      attributes: [
        { attributeId: 2, valueId: color },
        { attributeId: 1, valueId: size },
      ],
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

export const bata: Manufacturer = {
  manufacturerId: 5,
  name: 'Bata',
  seName: 'bata',
  pictureUrl: null,
  published: true,
  displayOrder: 0,
};
