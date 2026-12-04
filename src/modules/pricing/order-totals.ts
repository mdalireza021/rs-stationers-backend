import { roundMoney } from '../catalog/price.formatter.js';

/**
 * Order totals, as nopCommerce's order total calculation. Only the subtotal
 * exists so far; shipping, the payment fee and discounts are added here as
 * those features arrive, so the cart and checkout always agree.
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
