/**
 * Whether the order ships free, as nopCommerce: every line's product ships
 * free, or the subtotal reaches `freeShippingOverAmount` (null turns that
 * off). An empty cart does not.
 */
export function qualifiesForFreeShipping(
  items: readonly { isFreeShipping: boolean }[],
  subTotal: number,
  freeShippingOverAmount: number | null,
): boolean {
  if (items.length === 0) return false;
  if (items.every((item) => item.isFreeShipping)) return true;
  return freeShippingOverAmount !== null && subTotal >= freeShippingOverAmount;
}
