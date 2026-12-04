import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  type AttributeSelection,
  ProductVariantResolver,
} from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  cartLineWarnings,
  COMBINATION_UNAVAILABLE_WARNING,
  OUT_OF_STOCK_WARNING,
  PRODUCT_UNAVAILABLE_WARNING,
  quantityProblems,
} from './cart-warnings.js';

const resolver = new ProductVariantResolver();
const select = (...pairs: [number, number[]][]): AttributeSelection[] =>
  pairs.map(([attributeId, valueIds]) => ({ attributeId, valueIds }));
/** Medium red: 5 in stock. */
const mediumRed = select([1, [11]], [2, [21]]);

const warningsFor = (
  product: Product,
  selections: AttributeSelection[],
  quantity: number,
) => cartLineWarnings(product, resolver.resolve(product, selections), quantity);

const variantOf = (product: Product, selections: AttributeSelection[]) => {
  const resolution = resolver.resolve(product, selections);
  if (!resolution.ok) throw new Error(resolution.errors.join('; '));
  return resolution.variant;
};

describe('cartLineWarnings', () => {
  it('has nothing to say about a line that can be bought', () => {
    expect(warningsFor(sneaker(), mediumRed, 5)).toEqual([]);
    expect(warningsFor(notebook(), select([1, [12]]), 2)).toEqual([]);
  });

  it('reports a product that is no longer sold', () => {
    expect(cartLineWarnings(null, null, 1)).toEqual([
      PRODUCT_UNAVAILABLE_WARNING,
    ]);
  });

  it('reports a disabled buy button before anything else', () => {
    expect(
      warningsFor(sneaker({ disableBuyButton: true }), mediumRed, 99),
    ).toEqual(['Classic Canvas Sneaker cannot be bought at the moment']);
  });

  it('reports values the product no longer has', () => {
    expect(warningsFor(sneaker(), select([1, [99]], [2, [21]]), 1)).toEqual([
      'Value 99 is not a Size option',
    ]);
  });

  it('asks for a required attribute added since the line was', () => {
    expect(warningsFor(sneaker(), select([1, [11]]), 1)).toEqual([
      'Please select Color',
    ]);
  });

  it('reports a combination no longer sold, or sold out', () => {
    expect(warningsFor(sneaker(), select([1, [13]], [2, [23]]), 1)).toEqual([
      COMBINATION_UNAVAILABLE_WARNING,
    ]);
    expect(warningsFor(sneaker(), select([1, [13]], [2, [22]]), 1)).toEqual([
      OUT_OF_STOCK_WARNING,
    ]);
  });

  it('reports every quantity problem at once', () => {
    expect(warningsFor(sneaker(), mediumRed, 11)).toEqual([
      'You can buy at most 10 of this product',
      'Only 5 left in stock',
    ]);
    expect(warningsFor(notebook(), select([1, [11]]), 1)).toEqual([
      'The minimum quantity for this product is 2',
    ]);
  });
});

describe('quantityProblems', () => {
  it('mentions what is already in the cart when adding to a line', () => {
    const variant = variantOf(sneaker(), mediumRed);

    expect(quantityProblems(sneaker(), variant, 6, 4)).toEqual([
      'Only 5 left in stock (4 already in your cart)',
    ]);
    expect(quantityProblems(sneaker(), variant, 4, 2)).toEqual([]);
  });

  it('checks the stock of the product when it has no combinations', () => {
    const product = notebook({ stockQuantity: 3 });
    const variant = variantOf(product, select([1, [11]]));

    expect(quantityProblems(product, variant, 4)).toEqual([
      'Only 3 left in stock',
    ]);
    expect(
      quantityProblems(
        notebook({ stockQuantity: 0 }),
        variantOf(notebook({ stockQuantity: 0 }), select([1, [11]])),
        2,
      ),
    ).toEqual([OUT_OF_STOCK_WARNING]);
  });
});
