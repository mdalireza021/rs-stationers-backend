import { roundMoney } from '../catalog/price.formatter.js';

/**
 * Order totals, as nopCommerce's order total calculation: the cart, the
 * checkout summary and the placed order all add up the same way.
 */

/** What one line costs: the unit price times the quantity, in whole poisha. */
export const lineSubTotal = (unitPrice: number, quantity: number): number =>
  roundMoney(unitPrice * quantity);

/**
 * The order subtotal: the sum of the line subtotals. Lines that cannot be
 * priced (`null`, e.g. a product that is no longer sold) count as nothing.
 */
export function orderSubTotal(
  lineSubTotals: readonly (number | null)[],
): number {
  return roundMoney(
    lineSubTotals.reduce<number>((total, amount) => total + (amount ?? 0), 0),
  );
}

/** What an order costs, part by part, in Taka. */
export interface OrderTotals {
  subTotal: number;
  shipping: number;
  /** The payment method's fee, e.g. for cash on delivery. */
  paymentFee: number;
  discount: number;
  /** subTotal + shipping + paymentFee − discount, never below 0. */
  total: number;
}

/** Adds up an order from its subtotal, shipping, payment fee and discount. */
export function orderTotals(parts: Omit<OrderTotals, 'total'>): OrderTotals {
  const subTotal = roundMoney(parts.subTotal);
  const shipping = roundMoney(parts.shipping);
  const paymentFee = roundMoney(parts.paymentFee);
  const discount = roundMoney(parts.discount);
  return {
    subTotal,
    shipping,
    paymentFee,
    discount,
    total: roundMoney(Math.max(0, subTotal + shipping + paymentFee - discount)),
  };
}
