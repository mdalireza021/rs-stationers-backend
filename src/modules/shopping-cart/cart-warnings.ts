import type {
  ResolvedVariant,
  VariantResolution,
} from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';

/**
 * Why a cart line cannot be bought, as nopCommerce's cart item warnings.
 * Adding to the cart refuses with these problems; the cart shows them on the
 * lines already in it, since products, stock and limits change after adding.
 */

export const PRODUCT_UNAVAILABLE_WARNING =
  'This product is no longer available';
export const COMBINATION_UNAVAILABLE_WARNING =
  'This combination of options is not available';
export const OUT_OF_STOCK_WARNING = 'This product is out of stock';

export const buyButtonDisabledWarning = (product: Product): string =>
  `${product.name} cannot be bought at the moment`;

/**
 * Problems with the selected values: required attributes without a value
 * (one message each), or else a combination that is not sold.
 */
export function selectionProblems(
  product: Product,
  variant: ResolvedVariant,
): string[] {
  if (!variant.isSelectionComplete) {
    const names = new Map(
      product.attributes.map((attribute) => [
        attribute.attributeId,
        attribute.name,
      ]),
    );
    return variant.missingAttributeIds.map(
      (attributeId) => `Please select ${names.get(attributeId)}`,
    );
  }
  return variant.isAvailable ? [] : [COMBINATION_UNAVAILABLE_WARNING];
}

/** ` (2 already in your cart)` when the list already holds some of the line. */
export const alreadyInNote = (inList: number, list = 'cart'): string =>
  inList > 0 ? ` (${inList} already in your ${list})` : '';

/** ` (2 more in your cart with other options)` when other lines hold some. */
export const otherLinesNote = (inOtherLines: number): string =>
  inOtherLines > 0
    ? ` (${inOtherLines} more in your cart with other options)`
    : '';

/**
 * What other cart lines hold of a line's product, and of the stock the line
 * takes from. The product's minimum and maximum count every line of the
 * product, and lines that differ only in extras (e.g. gift wrap), or that
 * are of a product without combinations, share one stock.
 */
export interface CartQuantities {
  /** Of the product, with any options. */
  product: number;
  /** Of the same stock: the product's own, or its combination's. */
  stock: number;
}

export const NO_OTHER_LINES: CartQuantities = Object.freeze({
  product: 0,
  stock: 0,
});

/** A cart line as it counts towards its product and its stock. */
export interface StockedLine {
  productId: number;
  /** As `ResolvedVariant.stockKey`: null for the product's own stock. */
  stockKey: string | null;
  quantity: number;
}

/**
 * The line as it counts towards its product's limits and stock, or null when
 * it cannot be bought in any quantity, so it counts for nothing: its product
 * is gone, or its values are not a variant that is sold.
 */
export function stockedLine(
  quantity: number,
  product: Product | null,
  resolution: VariantResolution | null,
): StockedLine | null {
  if (!product || !resolution?.ok) return null;
  const { variant } = resolution;
  if (!variant.isSelectionComplete || !variant.isAvailable) return null;
  return { productId: product.productId, stockKey: variant.stockKey, quantity };
}

const stockBucket = (productId: number, stockKey: string | null): string =>
  `${productId}|${stockKey ?? ''}`;

/** What `lines` hold together of a product, and of one of its stocks. */
export function heldOf(
  lines: readonly (StockedLine | null)[],
  productId: number,
  stockKey: string | null,
): CartQuantities {
  const bucket = stockBucket(productId, stockKey);
  const held = { product: 0, stock: 0 };
  for (const line of lines) {
    if (line?.productId !== productId) continue;
    held.product += line.quantity;
    if (stockBucket(line.productId, line.stockKey) === bucket) {
      held.stock += line.quantity;
    }
  }
  return held;
}

/**
 * For each line, what the cart's other lines hold of its product and its
 * stock, in the same order; null lines (see `stockedLine`) hold nothing.
 */
export function otherLines(
  lines: readonly (StockedLine | null)[],
): CartQuantities[] {
  return lines.map((line) => {
    if (!line) return NO_OTHER_LINES;
    const held = heldOf(lines, line.productId, line.stockKey);
    return {
      product: held.product - line.quantity,
      stock: held.stock - line.quantity,
    };
  });
}

/**
 * Problems with `quantity` against the product's minimum and maximum. `note`
 * follows the maximum's message, e.g. `alreadyInNote(...)`.
 */
export function limitProblems(
  product: Product,
  quantity: number,
  note = '',
): string[] {
  const problems: string[] = [];
  if (quantity < product.orderMinimumQuantity) {
    problems.push(
      `The minimum quantity for this product is ${product.orderMinimumQuantity}`,
    );
  }
  if (quantity > product.orderMaximumQuantity) {
    problems.push(
      `You can buy at most ${product.orderMaximumQuantity} of this product${note}`,
    );
  }
  return problems;
}

/** Problems with `quantity` against the variant's stock. */
export function stockProblems(
  variant: ResolvedVariant,
  quantity: number,
  note = '',
): string[] {
  if (!variant.inStock) return [OUT_OF_STOCK_WARNING];
  return quantity > variant.stockQuantity
    ? [`Only ${variant.stockQuantity} left in stock${note}`]
    : [];
}

/**
 * Problems with buying `quantity` of the variant in one line while `besides`
 * more of the product and of its stock are in the cart's other lines (or,
 * when adding, already in the cart): the product's minimum and maximum, and
 * the stock, apply to them together. `note` says in the maximum's and the
 * stock's messages what `besides` holds.
 */
export function quantityProblems(
  product: Product,
  variant: ResolvedVariant,
  quantity: number,
  besides: CartQuantities = NO_OTHER_LINES,
  note: (held: number) => string = otherLinesNote,
): string[] {
  return [
    ...limitProblems(
      product,
      quantity + besides.product,
      note(besides.product),
    ),
    ...stockProblems(variant, quantity + besides.stock, note(besides.stock)),
  ];
}

/**
 * Everything that stops `quantity` of a cart line from being bought as it is
 * now; empty when it can be. `product` is null when the product is gone or
 * unpublished, and `resolution` is the line's selection resolved against it.
 * `besides` is what the cart's other lines hold (see `otherLines`).
 */
export function cartLineWarnings(
  product: Product | null,
  resolution: VariantResolution | null,
  quantity: number,
  besides: CartQuantities = NO_OTHER_LINES,
): string[] {
  if (!product || !resolution) return [PRODUCT_UNAVAILABLE_WARNING];
  if (product.disableBuyButton) return [buyButtonDisabledWarning(product)];
  // The product's attributes changed since the line was added.
  if (!resolution.ok) return resolution.errors;

  const selection = selectionProblems(product, resolution.variant);
  if (selection.length > 0) return selection;
  return quantityProblems(product, resolution.variant, quantity, besides);
}
