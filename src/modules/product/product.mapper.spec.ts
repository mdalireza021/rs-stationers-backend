import { sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { slugify, toProductDetailsDto } from './product.mapper.js';

describe('slugify', () => {
  it.each([
    ['Back to School', 'back-to-school'],
    ['  A5 / Spiral  Notebook! ', 'a5-spiral-notebook'],
    ['Café crème', 'café-crème'],
    ['স্কুল ব্যাগ', 'স্কুল-ব্যাগ'],
    ['কলম ২০২৬', 'কলম-২০২৬'],
    ['!!!', ''],
  ])('%s → %s', (text, slug) => {
    expect(slugify(text)).toBe(slug);
  });
});

describe('toProductDetailsDto', () => {
  it('gives Bangla tags a usable SeName and encodes the share link', () => {
    const product = sneaker({ seName: 'স্কুল-ব্যাগ', tags: ['স্কুল ব্যাগ'] });
    const resolution = new ProductVariantResolver().resolve(product, []);
    if (!resolution.ok) throw new Error('unexpected');

    const details = toProductDetailsDto(product, resolution.variant, {
      manufacturers: [],
      websiteUrl: 'https://rs.test',
      totalShoppingCartProducts: 0,
    });

    expect(details.ProductTags).toEqual([
      { Name: 'স্কুল ব্যাগ', SeName: 'স্কুল-ব্যাগ' },
    ]);
    expect(details.ShareUrl).toBe(
      `https://rs.test/${encodeURIComponent('স্কুল-ব্যাগ')}`,
    );
  });
});
