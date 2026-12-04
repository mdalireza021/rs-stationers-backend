import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { wishlistLineWarnings } from './wishlist-warnings.js';

describe('wishlistLineWarnings', () => {
  const resolver = new ProductVariantResolver();

  it('accepts a sold variant that is out of stock', () => {
    const product = sneaker();
    const resolution = resolver.resolve(product, [
      { attributeId: 1, valueIds: [13] },
      { attributeId: 2, valueIds: [22] },
    ]);

    expect(wishlistLineWarnings(product, resolution, 1)).toEqual([]);
  });

  it('reports a product no longer sold, changed options and broken limits', () => {
    expect(wishlistLineWarnings(null, null, 1)).toEqual([
      'This product is no longer available',
    ]);

    const product = sneaker();
    expect(
      wishlistLineWarnings(
        product,
        resolver.resolve(product, [{ attributeId: 9, valueIds: [1] }]),
        1,
      ),
    ).toEqual(['Attribute 9 does not belong to this product']);
    expect(
      wishlistLineWarnings(
        product,
        resolver.resolve(product, [
          { attributeId: 1, valueIds: [13] },
          { attributeId: 2, valueIds: [23] },
        ]),
        1,
      ),
    ).toEqual(['This combination of options is not available']);

    const book = notebook();
    expect(
      wishlistLineWarnings(
        book,
        resolver.resolve(book, [{ attributeId: 1, valueIds: [11] }]),
        1,
      ),
    ).toEqual(['The minimum quantity for this product is 2']);
  });
});
