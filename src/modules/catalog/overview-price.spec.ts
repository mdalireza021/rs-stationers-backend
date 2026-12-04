import {
  eraser,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import { hasStock, overviewPrice } from './overview-price.js';
import { ProductVariantResolver } from './product-variant.resolver.js';

const resolver = new ProductVariantResolver();

describe('overviewPrice', () => {
  it('shows the cheapest combination, with its own old price', () => {
    // Large red is overridden at 1,300 (was 1,500); the rest cost 1,450+.
    expect(overviewPrice(sneaker(), resolver)).toEqual({
      price: 1300,
      oldPrice: 1500,
      priceVaries: true,
    });
  });

  it('takes the cheapest value of a required attribute no combination covers', () => {
    expect(overviewPrice(notebook(), resolver)).toEqual({
      price: 120,
      oldPrice: null,
      priceVaries: true,
    });
  });

  it('shows a product without attributes at its price', () => {
    expect(overviewPrice(eraser(), resolver)).toEqual({
      price: 15,
      oldPrice: 20,
      priceVaries: false,
    });
  });

  it('does not vary when every choice costs the same', () => {
    const product = notebook();
    product.attributes[0].values[1].priceAdjustment = 0;

    expect(overviewPrice(product, resolver)).toMatchObject({
      price: 120,
      priceVaries: false,
    });
  });

  it('counts a priced optional extra as a varying price', () => {
    const product = eraser({
      attributes: [{ ...notebook().attributes[0], isRequired: false }],
    });

    expect(overviewPrice(product, resolver)).toMatchObject({
      price: 15,
      priceVaries: true,
    });
  });

  it('falls back to the base price when no combination can be resolved', () => {
    const product = sneaker();
    product.combinations = product.combinations.map((combination) => ({
      ...combination,
      attributes: [{ attributeId: 1, valueId: 99 }],
    }));

    expect(overviewPrice(product, resolver)).toEqual({
      price: 1450,
      oldPrice: 1800,
      priceVaries: false,
    });
  });
});

describe('hasStock', () => {
  it('looks at the combinations when there are any', () => {
    expect(hasStock(sneaker())).toBe(true);
    const soldOut = sneaker();
    soldOut.combinations.forEach((c) => (c.stockQuantity = 0));
    expect(hasStock(soldOut)).toBe(false);
  });

  it("looks at the product's stock otherwise", () => {
    expect(hasStock(eraser())).toBe(true);
    expect(hasStock(eraser({ stockQuantity: 0 }))).toBe(false);
  });
});
