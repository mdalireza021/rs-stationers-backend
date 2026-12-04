import { roundMoney } from '../catalog/price.formatter.js';
import type { ShippingRate } from './schemas/shipping-rate.schema.js';

/** A rate's place and amount: what the lookup needs. */
export type RateEntry = Pick<ShippingRate, 'districtId' | 'cityId' | 'rate'>;

/**
 * What one shipping method costs for the address: the city's rate, else the
 * district's, else the method's default. Null when none applies: the method
 * does not deliver there.
 */
export function rateFor(
  rates: readonly RateEntry[],
  districtId: number,
  cityId: number | null,
): number | null {
  const at = (district: number | null, city: number | null) =>
    rates.find((r) => r.districtId === district && r.cityId === city);
  const rate =
    (cityId === null ? undefined : at(districtId, cityId)) ??
    at(districtId, null) ??
    at(null, null);
  return rate ? roundMoney(rate.rate) : null;
}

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

/**
 * How much more the order needs to ship free, or null when it already does or
 * the store has no free-shipping amount.
 */
export function amountToFreeShipping(
  freeShipping: boolean,
  subTotal: number,
  freeShippingOverAmount: number | null,
): number | null {
  if (freeShipping || freeShippingOverAmount === null) return null;
  return roundMoney(Math.max(0, freeShippingOverAmount - subTotal));
}
