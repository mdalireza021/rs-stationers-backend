import { Mongoose } from 'mongoose';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { productIntegrityErrors } from './product-integrity.js';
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

  it('makes schema validation fail, so the seed cannot store an inconsistent product', async () => {
    const Product = new Mongoose().model('Product', ProductSchema);

    await expect(new Product(sneaker()).validate()).resolves.toBeUndefined();
    await expect(
      new Product(sneaker({ orderMinimumQuantity: 20 })).validate(),
    ).rejects.toThrow(/The minimum quantity \(20\) is above the maximum/);
  });
});
