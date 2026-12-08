import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  type AttributeSelection,
  ProductVariantResolver,
} from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  alreadyInNote,
  cartLineWarnings,
  COMBINATION_UNAVAILABLE_WARNING,
  otherLines,
  OUT_OF_STOCK_WARNING,
  PRODUCT_UNAVAILABLE_WARNING,
  quantityProblems,
  stockedLine,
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
  it('mentions what is already in the cart when adding to it', () => {
    const variant = variantOf(sneaker(), mediumRed);
    const held = (product: number, stock: number) => ({ product, stock });

    expect(
      quantityProblems(sneaker(), variant, 2, held(4, 4), alreadyInNote),
    ).toEqual(['Only 5 left in stock (4 already in your cart)']);
    expect(
      quantityProblems(sneaker(), variant, 2, held(2, 2), alreadyInNote),
    ).toEqual([]);
    // Other sizes count towards the maximum, not towards this stock.
    expect(
      quantityProblems(sneaker(), variant, 2, held(9, 1), alreadyInNote),
    ).toEqual([
      'You can buy at most 10 of this product (9 already in your cart)',
    ]);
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

describe('otherLines', () => {
  /** The warnings of each line, counted with the cart's other lines. */
  const cartWarnings = (
    product: Product,
    lines: [AttributeSelection[], number][],
  ) => {
    const resolved = lines.map(
      ([selections, quantity]) =>
        [resolver.resolve(product, selections), quantity] as const,
    );
    const besides = otherLines(
      resolved.map(([resolution, quantity]) =>
        stockedLine(quantity, product, resolution),
      ),
    );
    return resolved.map(([resolution, quantity], index) =>
      cartLineWarnings(product, resolution, quantity, besides[index]),
    );
  };
  const giftWrapped = select([1, [11]], [2, [21]], [3, [31]]);

  it("shares a combination's stock between lines that differ only in extras", () => {
    expect(
      cartWarnings(sneaker(), [
        [mediumRed, 3],
        [giftWrapped, 3],
        [select([1, [12]], [2, [21]]), 4],
      ]),
    ).toEqual([
      ['Only 5 left in stock (3 more in your cart with other options)'],
      ['Only 5 left in stock (3 more in your cart with other options)'],
      // Large red has stock of its own; the product's 10 is not passed.
      [],
    ]);
    expect(
      cartWarnings(sneaker(), [
        [mediumRed, 2],
        [giftWrapped, 3],
      ]),
    ).toEqual([[], []]);
  });

  it("applies the product's minimum, maximum and own stock to all its lines", () => {
    const pages100 = select([1, [11]]);
    const pages200 = select([1, [12]]);

    expect(
      cartWarnings(notebook(), [
        [pages100, 60],
        [pages200, 50],
      ]),
    ).toEqual([
      [
        'You can buy at most 100 of this product (50 more in your cart with other options)',
      ],
      [
        'You can buy at most 100 of this product (60 more in your cart with other options)',
      ],
    ]);
    expect(
      cartWarnings(notebook({ stockQuantity: 80 }), [
        [pages100, 50],
        [pages200, 40],
      ]),
    ).toEqual([
      ['Only 80 left in stock (40 more in your cart with other options)'],
      ['Only 80 left in stock (50 more in your cart with other options)'],
    ]);
    // One of each reaches the minimum of 2 together.
    expect(
      cartWarnings(notebook(), [
        [pages100, 1],
        [pages200, 1],
      ]),
    ).toEqual([[], []]);
  });

  it('leaves out lines that cannot be bought at all', () => {
    expect(
      cartWarnings(sneaker(), [
        [mediumRed, 5],
        // XL white is not sold, and Medium alone is not a variant.
        [select([1, [13]], [2, [23]]), 9],
        [select([1, [11]]), 9],
      ]),
    ).toEqual([[], [COMBINATION_UNAVAILABLE_WARNING], ['Please select Color']]);
    expect(stockedLine(1, null, null)).toBeNull();
  });
});
