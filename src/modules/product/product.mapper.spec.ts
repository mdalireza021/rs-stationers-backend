import { sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { toProductDetailsDto } from './product.mapper.js';

describe('toProductDetailsDto', () => {
  it('gives Bangla tags a usable SeName and encodes the share link', () => {
    const product = sneaker({ seName: 'স্কুল-ব্যাগ', tags: ['স্কুল ব্যাগ'] });
    const resolution = new ProductVariantResolver().resolve(product, []);
    if (!resolution.ok) throw new Error('unexpected');

    const details = toProductDetailsDto(product, resolution.variant, {
      manufacturers: [],
      websiteUrl: 'https://rs.test',
      totalShoppingCartProducts: 0,
      isInWishlist: false,
      storefront: {
        shoppingCartEnabled: true,
        wishlistEnabled: true,
        returnPolicy: '7-day easy return',
      },
    });

    expect(details.ProductTags).toEqual([
      { Name: 'স্কুল ব্যাগ', SeName: 'স্কুল-ব্যাগ' },
    ]);
    expect(details.ShareUrl).toBe(
      `https://rs.test/${encodeURIComponent('স্কুল-ব্যাগ')}`,
    );
  });
});
