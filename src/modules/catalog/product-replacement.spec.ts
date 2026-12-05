import { sneaker, without } from '../../../test/fixtures/catalog.fixtures.js';
import {
  type ProductReplacement,
  withStoredValues,
} from './product-replacement.js';

/** The sneaker as an edit leaves it: no published flag, no stock. */
const edit = (): ProductReplacement => {
  const product = without(sneaker(), 'productId');
  return {
    ...product,
    published: null,
    stockQuantity: null,
    combinations: product.combinations.map((combination) => ({
      ...combination,
      attributesKey: '',
      stockQuantity: null,
    })),
  };
};

describe('withStoredValues', () => {
  it('keeps the stored published flag and the stock of each combination, by its values', () => {
    const replacement = edit();
    // The form lists the combinations in another order, attributes too.
    replacement.combinations.reverse();
    replacement.combinations[0].attributes.reverse();

    const input = withStoredValues(
      replacement,
      sneaker({ published: false, stockQuantity: 3 }),
    );

    expect(input.published).toBe(false);
    expect(input.stockQuantity).toBe(3);
    const stock: Record<string, number> = Object.fromEntries(
      input.combinations.map((c) => [c.sku ?? '', c.stockQuantity]),
    );
    expect(stock).toEqual({
      'SNK-11-21': 5,
      'SNK-11-22': 3,
      'SNK-11-23': 7,
      'SNK-12-21': 4,
      'SNK-12-22': 6,
      'SNK-12-23': 2,
      'SNK-13-21': 8,
      'SNK-13-22': 0,
    });
  });

  it('uses what the form gives, and no stock for a new combination', () => {
    const replacement = edit();
    replacement.published = true;
    replacement.stockQuantity = 9;
    replacement.combinations[0].stockQuantity = 40;
    replacement.combinations.push({
      ...replacement.combinations[0],
      attributes: [
        { attributeId: 2, valueId: 23 },
        { attributeId: 1, valueId: 13 },
      ],
      sku: 'SNK-13-23',
      stockQuantity: null,
    });

    const input = withStoredValues(replacement, sneaker({ published: false }));

    expect(input).toMatchObject({ published: true, stockQuantity: 9 });
    expect(input.combinations[0].stockQuantity).toBe(40);
    expect(input.combinations.at(-1)).toMatchObject({
      sku: 'SNK-13-23',
      stockQuantity: 0,
    });
  });

  it('publishes a new product with no stock', () => {
    const input = withStoredValues(edit(), null);

    expect(input.published).toBe(true);
    expect(input.stockQuantity).toBe(0);
    expect(input.combinations.every((c) => c.stockQuantity === 0)).toBe(true);
  });
});
