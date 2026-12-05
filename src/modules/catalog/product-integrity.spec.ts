import { Mongoose } from 'mongoose';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { productIntegrityErrors } from './product-integrity.js';
import { AttributeControlType } from './schemas/attribute-control-type.js';
import { ProductSchema } from './schemas/product.schema.js';

describe('productIntegrityErrors', () => {
  it('accepts consistent products', () => {
    expect(productIntegrityErrors(sneaker())).toEqual([]);
    expect(productIntegrityErrors(notebook())).toEqual([]);
  });

  it('lists every rule a product breaks', () => {
    const product = sneaker({
      orderMinimumQuantity: 5,
      orderMaximumQuantity: 2,
    });
    const [color, size] = product.attributes;
    product.pictures.push({ ...product.pictures[0] });
    product.attributes.push({ ...size, values: [] });
    color.values.push({ ...color.values[0] });
    color.values[1].pictureId = 99;
    product.combinations.push(
      { ...product.combinations[0] },
      {
        attributes: [
          { attributeId: 1, valueId: 11 },
          { attributeId: 1, valueId: 12 },
          { attributeId: 7, valueId: 1 },
          { attributeId: 2, valueId: 98 },
        ],
        attributesKey: '',
        sku: null,
        stockQuantity: 1,
        overriddenPrice: null,
        overriddenOldPrice: null,
        pictureId: 42,
      },
      {
        attributes: [],
        attributesKey: '',
        sku: null,
        stockQuantity: 1,
        overriddenPrice: null,
        overriddenOldPrice: null,
        pictureId: null,
      },
    );

    expect(productIntegrityErrors(product)).toEqual([
      'Picture id 3 is used more than once',
      'The minimum quantity (5) is above the maximum (2)',
      'Attribute id 1 is used more than once',
      'Attribute 2 (Color) uses value id 21 more than once',
      'Attribute 2 (Color) value 22 shows picture 99, which the product does not have',
      'Attribute 1 (Size) is required but has no values',
      'Combination 9 repeats an earlier combination',
      'Combination 10 gives single-choice attribute 1 several values',
      'Combination 10 uses unknown attribute 7',
      'Combination 10 uses value 98, which attribute 2 does not have',
      'Combination 10 shows picture 42, which the product does not have',
      'Combination 11 has no attribute values',
    ]);
  });

  describe('prices', () => {
    const value = (valueId: number, priceAdjustment: number) => ({
      valueId,
      name: `Value ${valueId}`,
      colorRgb: null,
      priceAdjustment,
      isPreSelected: false,
      pictureId: null,
      displayOrder: 0,
    });

    it('refuses attribute values that can bring the price to 0 or below', () => {
      const pages = notebook().attributes[0];
      // tk 120 − 60 (single choice) − 40 − 30 (both checkboxes) = −10.
      const product = notebook({
        attributes: [
          { ...pages, values: [value(11, 0), value(12, -60)] },
          {
            attributeId: 2,
            name: 'Offers',
            controlType: AttributeControlType.Checkboxes,
            isRequired: false,
            displayOrder: 1,
            values: [value(21, -40), value(22, -30), value(23, 15)],
          },
        ],
      });

      expect(productIntegrityErrors(product)).toEqual([
        'With the attribute values that cost least, the price comes to -tk 10.00: every choice must cost more than tk 0.00',
      ]);
      // tk 120 − 60 − 40 − 19 = tk 1: fine.
      product.attributes[1].values[1].priceAdjustment = -19;
      expect(productIntegrityErrors(product)).toEqual([]);
    });

    it('counts an optional attribute as left out, and a required one at its cheapest', () => {
      const pages = notebook().attributes[0];
      const product = notebook({
        price: 50,
        attributes: [
          { ...pages, isRequired: false, values: [value(11, 20)] },
          {
            ...pages,
            attributeId: 2,
            isRequired: true,
            values: [value(21, -50), value(22, 10)],
          },
        ],
      });
      expect(productIntegrityErrors(product)).toEqual([
        'With the attribute values that cost least, the price comes to tk 0.00: every choice must cost more than tk 0.00',
      ]);
    });

    it('lets a product with no price and nothing lowering it be free', () => {
      expect(productIntegrityErrors(notebook({ price: 0 }))).toEqual([]);
    });

    it('refuses a combination at 0, or one its own values or extras bring to 0', () => {
      const product = sneaker({ price: 100 });
      const [, size, extras] = product.attributes;
      size.values[0].priceAdjustment = -100; // M
      extras.values[0].priceAdjustment = -20; // Gift wrap, an extra
      product.combinations[3].overriddenPrice = 0; // L red
      product.combinations[6].overriddenPrice = 15; // XL red

      expect(productIntegrityErrors(product)).toEqual([
        'Combination 1 comes to -tk 20.00 with the values that cost least: every choice must cost more than tk 0.00',
        'Combination 2 comes to -tk 20.00 with the values that cost least: every choice must cost more than tk 0.00',
        'Combination 3 comes to -tk 20.00 with the values that cost least: every choice must cost more than tk 0.00',
        'Combination 4 has an overridden price of 0: leave it out to use the computed price',
        'Combination 7 comes to -tk 5.00 with the values that cost least: every choice must cost more than tk 0.00',
      ]);
    });
  });

  it('makes schema validation fail, so the seed cannot store an inconsistent product', async () => {
    const Product = new Mongoose().model('Product', ProductSchema);

    await expect(new Product(sneaker()).validate()).resolves.toBeUndefined();
    await expect(
      new Product(sneaker({ orderMinimumQuantity: 20 })).validate(),
    ).rejects.toThrow(/The minimum quantity \(20\) is above the maximum/);
  });
});
