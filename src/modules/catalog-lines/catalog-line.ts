import { effectivePrice } from '../variant-pricing/effective-price.js';
import type { PriceInput } from '../variant-pricing/effective-price.js';
import type { StockLevel } from '../inventory/stock-status.js';
import { canSupply } from '../storefront/offer.js';
import {
  alreadyInNote,
  otherLinesNote,
  OUT_OF_STOCK_WARNING,
  PRODUCT_UNAVAILABLE_WARNING,
} from '../shopping-cart/cart-warnings.js';

/**
 * A variant of the new catalog as the cart, checkout and orders see it:
 * everything read from PostgreSQL, nothing taken from a client.
 */
export interface CatalogLine {
  variantRowId: string;
  /** The public `VariantId`. */
  variantId: number;
  sku: string;
  /** The public `ProductId` of the new catalog. */
  productId: number;
  productName: string;
  productSlug: string;
  /** The option values, e.g. `Red / A4`; null for a variant without options. */
  title: string | null;
  attributes: { name: string; value: string }[];
  /** Whether the product and the variant are active, not deleted and priced. */
  onSale: boolean;
  isFreeShipping: boolean;
  picture: {
    id: number;
    url: string;
    thumbUrl: string | null;
    fullSizeUrl: string | null;
    altText: string | null;
    title: string | null;
  } | null;
  price: PriceInput | null;
  level: StockLevel | null;
  minQuantity: number;
  maxQuantity: number;
}

/** The selected values for display, e.g. `Color: Red; Size: A4`. */
export const lineAttributeInfo = (
  attributes: CatalogLine['attributes'],
): string =>
  attributes.map(({ name, value }) => `${name}: ${value}`).join('; ');

/** Today's selling price and the regular one, in Taka; null when unpriced. */
export function linePrice(
  line: CatalogLine,
  at: Date,
): { unitPrice: number; regularPrice: number } | null {
  if (!line.price) return null;
  return {
    unitPrice: Number(effectivePrice(line.price, { at }).effectivePrice),
    regularPrice: Number(line.price.regularPrice),
  };
}

/**
 * Why `quantity` of the variant cannot be bought now; empty when it can be.
 * `line` is undefined when the variant is gone. `inList` is what the cart
 * already holds of it when adding.
 */
export function catalogLineProblems(
  line: CatalogLine | undefined,
  quantity: number,
  inList = 0,
): string[] {
  if (!line?.onSale) return [PRODUCT_UNAVAILABLE_WARNING];
  const total = quantity + inList;
  const note = inList > 0 ? alreadyInNote(inList) : otherLinesNote(0);
  const problems: string[] = [];
  if (total < line.minQuantity) {
    problems.push(
      `The minimum quantity for this product is ${line.minQuantity}`,
    );
  }
  if (total > line.maxQuantity) {
    problems.push(
      `You can buy at most ${line.maxQuantity} of this product${note}`,
    );
  }
  if (!canSupply(line.level, total)) {
    const left = stockLeft(line.level);
    problems.push(
      left > 0 ? `Only ${left} left in stock${note}` : OUT_OF_STOCK_WARNING,
    );
  }
  return problems;
}

/** How many can still be bought, backorders included. */
function stockLeft(level: StockLevel | null): number {
  if (!level) return 0;
  const available = level.onHandQty - level.reservedQty - level.safetyStockQty;
  const backorder = level.allowBackorder ? (level.backorderLimit ?? 0) : 0;
  return Math.max(0, available + backorder);
}
