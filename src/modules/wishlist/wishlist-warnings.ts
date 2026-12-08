import type { VariantResolution } from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  limitProblems,
  PRODUCT_UNAVAILABLE_WARNING,
  selectionProblems,
} from '../shopping-cart/cart-warnings.js';

/**
 * Why a wishlist line cannot be moved to the cart as it is, leaving out the
 * stock: a wishlist keeps products that are out of stock, as a list of what
 * to buy later. Empty when it can be moved. `product` is null when it is no
 * longer sold, and `resolution` is the line's selection resolved against it.
 */
export function wishlistLineWarnings(
  product: Product | null,
  resolution: VariantResolution | null,
  quantity: number,
): string[] {
  if (!product || !resolution) return [PRODUCT_UNAVAILABLE_WARNING];
  // The product's attributes changed since the line was added.
  if (!resolution.ok) return resolution.errors;

  const selection = selectionProblems(product, resolution.variant);
  if (selection.length > 0) return selection;
  return limitProblems(product, quantity);
}
