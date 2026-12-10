import {
  type CatalogLine,
  lineAttributeInfo,
  linePrice,
} from '../catalog-lines/catalog-line.js';
import { lineSubTotal } from '../pricing/order-totals.js';
import type { OrderItem } from './schemas/order.schema.js';

/**
 * The snapshot of a variant being bought: copies of its names, SKU, values
 * and price at `at`, so the order reads the same whatever the catalog does
 * later. Null when it cannot be priced.
 */
export function variantOrderItem(
  variant: CatalogLine,
  quantity: number,
  at: Date,
): OrderItem | null {
  const price = linePrice(variant, at);
  if (!price) return null;
  return {
    productId: 0,
    variantId: variant.variantId,
    catalogProductId: variant.productId,
    productName: variant.productName,
    productSeName: variant.productSlug,
    variantTitle: variant.title,
    sku: variant.sku,
    attributes: [],
    selectedAttributes: variant.attributes.map((a) => ({ ...a })),
    attributeInfo: lineAttributeInfo(variant.attributes),
    stockKey: null,
    pictureUrl: variant.picture?.thumbUrl ?? variant.picture?.url ?? null,
    quantity,
    unitPrice: price.unitPrice,
    regularPrice: price.regularPrice,
    subTotal: lineSubTotal(price.unitPrice, quantity),
    discount: 0,
  };
}

/** The order lines that are variants, as the stock service takes them. */
export const variantLinesOf = (
  items: readonly OrderItem[],
): { variantId: number; quantity: number }[] =>
  items.flatMap(({ variantId, quantity }) =>
    variantId === undefined ? [] : [{ variantId, quantity }],
  );
