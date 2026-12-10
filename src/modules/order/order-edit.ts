import { attributeValueKey } from '../catalog/attribute-key.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import {
  lineSubTotal,
  orderSubTotal,
  orderTotals,
  type OrderTotals,
} from '../pricing/order-totals.js';
import type {
  Order,
  OrderItem,
  OrderItemAttribute,
} from './schemas/order.schema.js';

/**
 * Editing a placed order's items, as nopCommerce's order edit. Pure: the
 * service prices new lines and applies the plan with the stock in one
 * transaction.
 */

/** A line of the edited order, as the administrator asked for it. */
export interface EditLineRequest {
  /** 0 for a variant line. */
  productId: number;
  /** A new-catalog variant, in place of a product and its values. */
  variantId?: number;
  attributes: readonly OrderItemAttribute[];
  quantity: number;
  /** Replaces the unit price (after discounts); the line then has no discount. */
  unitPrice?: number | null;
}

/** Stock an edit takes (positive) or puts back (negative). */
export interface StockChange {
  productId: number;
  /** As `OrderItem.stockKey`: null for the product's own stock. */
  stockKey: string | null;
  quantity: number;
}

export interface ItemsEdit {
  items: OrderItem[];
  stock: StockChange[];
  /** What changed, for the order's history. */
  changes: string[];
}

/**
 * Which item a line is: its product and attribute values, e.g. `1001#1:11|2:21`.
 * The order of the attributes and values does not matter.
 */
export function lineKey(
  productId: number,
  attributes: readonly OrderItemAttribute[],
  variantId?: number,
): string {
  if (variantId !== undefined) return `variant:${variantId}`;
  const pairs = attributes.flatMap(({ attributeId, valueIds }) =>
    valueIds.map((valueId) => ({ attributeId, valueId })),
  );
  return `${productId}#${attributeValueKey(pairs)}`;
}

const keyOf = (line: {
  productId: number;
  attributes: readonly OrderItemAttribute[];
  variantId?: number;
}): string => lineKey(line.productId, line.attributes, line.variantId);

/** Errors for lines that repeat an earlier line's product and attributes. */
export function repeatedLines(requests: readonly EditLineRequest[]): string[] {
  const first = new Map<string, number>();
  return requests.flatMap((request, index) => {
    const key = keyOf(request);
    const earlier = first.get(key);
    if (earlier === undefined) {
      first.set(key, index);
      return [];
    }
    return [
      `items[${index}] has the product and attributes of items[${earlier}]; give their total quantity in one line`,
    ];
  });
}

/** How an item reads in the order's history. */
export const itemLabel = (item: OrderItem): string =>
  item.attributeInfo
    ? `${item.productName} (${item.attributeInfo})`
    : item.productName;

/**
 * `item` at another quantity: the same unit price and the same discount per
 * unit, unless `unitPrice` replaces the price (and the discount with it).
 */
function resized(
  item: OrderItem,
  quantity: number,
  unitPrice: number | null | undefined,
): OrderItem {
  if (unitPrice !== null && unitPrice !== undefined) {
    const price = roundMoney(unitPrice);
    return {
      ...item,
      quantity,
      unitPrice: price,
      subTotal: lineSubTotal(price, quantity),
      discount: 0,
    };
  }
  const discountPerUnit = (item.discount ?? 0) / item.quantity;
  return {
    ...item,
    quantity,
    subTotal: lineSubTotal(item.unitPrice, quantity),
    discount: roundMoney(discountPerUnit * quantity),
  };
}

/**
 * The order's items after an edit, in the order requested. A line with the
 * product and attribute values of an item keeps that item, with its unit
 * price and discount per unit, at the new quantity. Other lines are new:
 * `added` holds them priced now, by `lineKey`. Items no line asks for are
 * removed. Their stock follows: more of a stock is taken, less is put back.
 * @throws Error when a new line is missing from `added`.
 */
export function planItems(
  current: readonly OrderItem[],
  requests: readonly EditLineRequest[],
  added: ReadonlyMap<string, OrderItem>,
): ItemsEdit {
  const currentByKey = new Map<string, OrderItem>();
  for (const item of current) {
    const key = keyOf(item);
    if (!currentByKey.has(key)) currentByKey.set(key, item);
  }

  const changes: string[] = [];
  const items = requests.map((request) => {
    const key = keyOf(request);
    const kept = currentByKey.get(key);
    if (kept) {
      const item = resized(kept, request.quantity, request.unitPrice);
      if (item.quantity !== kept.quantity) {
        changes.push(
          `${itemLabel(item)}: quantity ${kept.quantity} → ${item.quantity}`,
        );
      }
      if (item.unitPrice !== kept.unitPrice) {
        changes.push(
          `${itemLabel(item)}: unit price ${formatPrice(kept.unitPrice)} → ${formatPrice(item.unitPrice)}`,
        );
      }
      return item;
    }
    const priced = added.get(key);
    if (!priced) throw new Error(`No price for the new line ${key}`);
    const item = resized(priced, request.quantity, request.unitPrice);
    changes.push(
      `${itemLabel(item)}: added ${item.quantity} at ${formatPrice(item.unitPrice)}`,
    );
    return item;
  });

  const kept = new Set(requests.map(keyOf));
  for (const item of current) {
    if (!kept.has(keyOf(item))) {
      changes.push(`${itemLabel(item)}: removed ${item.quantity}`);
    }
  }

  return { items, stock: stockChanges(current, items), changes };
}

/** The stock to take or put back to go from `before` to `after`. */
function stockChanges(
  before: readonly OrderItem[],
  after: readonly OrderItem[],
): StockChange[] {
  const changes = new Map<string, StockChange>();
  const add = (item: OrderItem, sign: 1 | -1) => {
    // A variant line's stock is its order reservation's.
    if (item.variantId !== undefined) return;
    const key = `${item.productId}|${item.stockKey ?? ''}`;
    const change = changes.get(key) ?? {
      productId: item.productId,
      stockKey: item.stockKey,
      quantity: 0,
    };
    change.quantity += sign * item.quantity;
    changes.set(key, change);
  };
  before.forEach((item) => add(item, -1));
  after.forEach((item) => add(item, 1));
  return [...changes.values()].filter((change) => change.quantity !== 0);
}

/**
 * The totals of the edited order. The subtotal discount and the order
 * discount it was placed with are kept, but never more than what they come
 * off; the payment fee is kept.
 */
export function editedTotals(
  order: Pick<
    Order,
    'orderSubTotalDiscount' | 'paymentMethodAdditionalFee' | 'orderDiscount'
  >,
  items: readonly OrderItem[],
  shipping: number,
): OrderTotals {
  const subTotal = orderSubTotal(items.map((item) => item.subTotal));
  const subTotalDiscount = Math.min(order.orderSubTotalDiscount ?? 0, subTotal);
  const beforeDiscount =
    subTotal - subTotalDiscount + shipping + order.paymentMethodAdditionalFee;
  return orderTotals({
    subTotal,
    subTotalDiscount,
    shipping,
    paymentFee: order.paymentMethodAdditionalFee,
    discount: Math.min(order.orderDiscount, Math.max(0, beforeDiscount)),
  });
}

/** The order's fields for its edited totals. */
export const totalsFields = (totals: OrderTotals) => ({
  orderSubtotal: totals.subTotal,
  orderSubTotalDiscount: totals.subTotalDiscount,
  orderShipping: totals.shipping,
  orderDiscount: totals.discount,
  orderTotal: totals.total,
});

/** The note an edit adds to the order's history. */
export function editNote(
  changes: readonly string[],
  totalBefore: number,
  totalAfter: number,
): string {
  const what =
    changes.length > 0 ? `: ${changes.join('; ')}` : '; nothing changed';
  const total =
    totalBefore === totalAfter
      ? ''
      : `. Total ${formatPrice(totalBefore)} → ${formatPrice(totalAfter)}`;
  return `The order was edited${what}${total}`;
}
