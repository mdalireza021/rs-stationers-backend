import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  type AttributeSelection,
  ProductVariantResolver,
  type ResolvedVariant,
} from './product-variant.resolver.js';
import type { Product } from './schemas/product.schema.js';

const SIZE = 1;
const COLOR = 2;
const EXTRAS = 3;
const [M, L, XL] = [11, 12, 13];
const [RED, GREEN, WHITE] = [21, 22, 23];
const [GIFT_WRAP, LACES] = [31, 32];

describe('ProductVariantResolver', () => {
  const resolver = new ProductVariantResolver();

  const resolve = (
    product: Product,
    selections: AttributeSelection[],
  ): ResolvedVariant => {
    const resolution = resolver.resolve(product, selections);
    if (!resolution.ok) throw new Error(resolution.errors.join('; '));
    return resolution.variant;
  };
  const sizeAndColor = (size: number, color: number) => [
    { attributeId: SIZE, valueIds: [size] },
    { attributeId: COLOR, valueIds: [color] },
  ];

  describe('preselected', () => {
    it('returns the pre-selected value of each attribute', () => {
      expect(resolver.preselected(sneaker())).toEqual([
        { attributeId: COLOR, valueIds: [WHITE] },
        { attributeId: SIZE, valueIds: [M] },
      ]);
    });

    it('keeps one value for single-choice attributes and all for checkboxes', () => {
      const product = sneaker();
      for (const attribute of product.attributes) {
        for (const value of attribute.values) value.isPreSelected = true;
      }

      expect(resolver.preselected(product)).toEqual([
        { attributeId: COLOR, valueIds: [RED] },
        { attributeId: SIZE, valueIds: [M] },
        { attributeId: EXTRAS, valueIds: [GIFT_WRAP, LACES] },
      ]);
    });
  });

  describe('with combinations', () => {
    it('uses the matching combination for SKU and stock, and the value picture', () => {
      expect(resolve(sneaker(), sizeAndColor(M, WHITE))).toEqual({
        selections: [
          { attributeId: SIZE, valueIds: [M] },
          { attributeId: COLOR, valueIds: [WHITE] },
        ],
        selectionKey: '1:11|2:23',
        missingAttributeIds: [],
        isSelectionComplete: true,
        isAvailable: true,
        price: 1450,
        oldPrice: 1800,
        sku: 'SNK-11-23',
        stockQuantity: 7,
        inStock: true,
        stockKey: '1:11|2:23',
        pictureId: 1,
      });
    });

    it('adds value price adjustments to the price and the old price', () => {
      expect(resolve(sneaker(), sizeAndColor(XL, RED))).toMatchObject({
        price: 1550,
        oldPrice: 1900,
        sku: 'SNK-13-21',
        stockQuantity: 8,
        pictureId: 2,
      });
    });

    it("prefers the combination's overridden prices and picture", () => {
      const product = sneaker();
      product.combinations[3].pictureId = 3; // L red

      expect(resolve(product, sizeAndColor(L, RED))).toMatchObject({
        price: 1300,
        oldPrice: 1500,
        pictureId: 3,
      });
    });

    it('adds extras on top of an overridden price and old price', () => {
      expect(
        resolve(sneaker(), [
          ...sizeAndColor(L, RED),
          { attributeId: EXTRAS, valueIds: [GIFT_WRAP] },
        ]),
      ).toMatchObject({ price: 1350, oldPrice: 1550 });
    });

    it("does not compare an overridden price with the product's old price", () => {
      const product = sneaker();
      product.combinations[3].overriddenOldPrice = null; // L red

      expect(resolve(product, sizeAndColor(L, RED))).toMatchObject({
        price: 1300,
        oldPrice: null,
      });
    });

    it('reports a sold-out combination as out of stock', () => {
      expect(resolve(sneaker(), sizeAndColor(XL, GREEN))).toMatchObject({
        isAvailable: true,
        stockQuantity: 0,
        inStock: false,
      });
    });

    it('reports a complete selection without a combination as not available', () => {
      expect(resolve(sneaker(), sizeAndColor(XL, WHITE))).toMatchObject({
        isSelectionComplete: true,
        isAvailable: false,
        stockQuantity: 0,
        inStock: false,
        sku: 'SNK',
        price: 1550,
      });
    });

    it('sums the stock of the combinations a partial selection can still become', () => {
      expect(
        resolve(sneaker(), [{ attributeId: SIZE, valueIds: [XL] }]),
      ).toMatchObject({
        missingAttributeIds: [COLOR],
        isSelectionComplete: false,
        isAvailable: true,
        stockQuantity: 8,
        inStock: true,
        price: 1550,
      });
    });

    it('lists missing required attributes in display order and falls back to the first picture', () => {
      expect(resolve(sneaker(), [])).toMatchObject({
        selections: [],
        selectionKey: '',
        missingAttributeIds: [SIZE, COLOR],
        stockQuantity: 35,
        pictureId: 1,
      });
    });

    it('treats an empty value list as not selected', () => {
      expect(
        resolve(sneaker(), [
          { attributeId: SIZE, valueIds: [] },
          { attributeId: COLOR, valueIds: [RED] },
        ]),
      ).toMatchObject({
        selections: [{ attributeId: COLOR, valueIds: [RED] }],
        missingAttributeIds: [SIZE],
      });
    });

    it('prices extras that no combination covers without changing the variant', () => {
      expect(
        resolve(sneaker(), [
          ...sizeAndColor(M, WHITE),
          { attributeId: EXTRAS, valueIds: [LACES, GIFT_WRAP, LACES] },
        ]),
      ).toMatchObject({
        selections: [
          { attributeId: SIZE, valueIds: [M] },
          { attributeId: COLOR, valueIds: [WHITE] },
          { attributeId: EXTRAS, valueIds: [GIFT_WRAP, LACES] },
        ],
        selectionKey: '1:11|2:23|3:31|3:32',
        isAvailable: true,
        price: 1530,
        oldPrice: 1880,
        sku: 'SNK-11-23',
        stockQuantity: 7,
        // The stock is the combination's, whatever the extras.
        stockKey: '1:11|2:23',
      });
    });

    it('has no stock key for a partial selection', () => {
      expect(
        resolve(sneaker(), [{ attributeId: SIZE, valueIds: [M] }]).stockKey,
      ).toBeNull();
    });
  });

  describe('without combinations', () => {
    it("uses the product's own SKU and stock", () => {
      expect(
        resolve(notebook(), [{ attributeId: 1, valueIds: [12] }]),
      ).toMatchObject({
        isAvailable: true,
        price: 160,
        oldPrice: null,
        sku: 'NB-A5',
        stockQuantity: 250,
        inStock: true,
        stockKey: null,
        pictureId: null,
      });
    });

    it('is out of stock when the product has no stock', () => {
      expect(
        resolve(notebook({ stockQuantity: 0 }), [
          { attributeId: 1, valueIds: [11] },
        ]),
      ).toMatchObject({ isAvailable: true, inStock: false });
    });
  });

  it('rejects unknown attributes and values, repeats and several single-choice values', () => {
    expect(
      resolver.resolve(sneaker(), [
        { attributeId: 9, valueIds: [1] },
        { attributeId: SIZE, valueIds: [M, 99] },
        { attributeId: COLOR, valueIds: [RED, GREEN] },
        { attributeId: COLOR, valueIds: [RED] },
      ]),
    ).toEqual({
      ok: false,
      errors: [
        'Attribute 9 does not belong to this product',
        'Value 99 is not a Size option',
        'Choose only one Size',
        'Choose only one Color',
        'Color was sent more than once',
      ],
    });
  });
});
