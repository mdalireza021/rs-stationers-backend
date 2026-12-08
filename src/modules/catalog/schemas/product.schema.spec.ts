import { Mongoose } from 'mongoose';
import { sneaker } from '../../../../test/fixtures/catalog.fixtures.js';
import { Product, ProductSchema } from './product.schema.js';

describe('ProductSchema', () => {
  const Model = new Mongoose().model(Product.name, ProductSchema);

  it('keys every combination by its values when validating', async () => {
    const product = sneaker();
    for (const combination of product.combinations) {
      combination.attributesKey = 'stale';
    }
    const document = new Model(product);

    await document.validate();
    expect(document.combinations.map((c) => c.attributesKey)).toEqual(
      sneaker().combinations.map((c) => c.attributesKey),
    );
    expect(document.combinations[0].attributesKey).toBe('1:11|2:21');
  });

  it('rejects a product that breaks its integrity rules', async () => {
    const document = new Model(
      sneaker({ orderMinimumQuantity: 5, orderMaximumQuantity: 2 }),
    );

    await expect(document.validate()).rejects.toThrow(
      'The minimum quantity (5) is above the maximum (2)',
    );
  });
});
