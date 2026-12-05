import { roundMoney } from '../catalog/price.formatter.js';
import {
  lineSubTotal,
  type OrderTotals,
  orderTotals,
} from '../pricing/order-totals.js';
import {
  type AppliedDiscount,
  type DiscountCalculator,
  type DiscountedProduct,
  timesQuantity,
} from './discount-engine.js';

/** A cart line with its product discount. */
export interface DiscountedLine {
  /** After the discount. */
  unitPrice: number;
  /** After the discount. */
  subTotal: number;
  /** What the discount took off the whole line. */
  discount: number;
  applied: AppliedDiscount[];
}

/** Prices `quantity` units of the product at `unitPrice` less its discount. */
export function discountLine(
  calculator: DiscountCalculator,
  product: DiscountedProduct,
  unitPrice: number,
  quantity: number,
): DiscountedLine {
  const perUnit = calculator.forProduct(product, unitPrice);
  const discounted = roundMoney(unitPrice - perUnit.amount);
  const subTotal = lineSubTotal(discounted, quantity);
  return {
    unitPrice: discounted,
    subTotal,
    discount: roundMoney(lineSubTotal(unitPrice, quantity) - subTotal),
    applied: timesQuantity(perUnit, quantity),
  };
}

/**
 * The subtotal less its subtotal discounts: what free shipping and the
 * minimum subtotal of shipping and order total discounts look at, as
 * nopCommerce, so a coupon that halves the cart cannot also unlock them.
 */
export const discountedSubTotal = (
  calculator: DiscountCalculator,
  subTotal: number,
): number => roundMoney(subTotal - calculator.forSubTotal(subTotal).amount);

/**
 * A shipping rate less the shopper's shipping discount, for a cart with this
 * subtotal (after subtotal discounts).
 */
export const discountedRate = (
  calculator: DiscountCalculator,
  rate: number,
  discountedSubTotal: number,
): number =>
  roundMoney(rate - calculator.forShipping(rate, discountedSubTotal).amount);

/**
 * The order's totals with the subtotal, shipping and order total discounts,
 * in that order, and what each discount took off. Shipping and order total
 * discounts check their minimum against the subtotal after subtotal
 * discounts.
 */
export function discountedTotals(
  calculator: DiscountCalculator,
  parts: { subTotal: number; shippingRate: number; paymentFee: number },
): { totals: OrderTotals; applied: AppliedDiscount[] } {
  const { subTotal, shippingRate, paymentFee } = parts;
  const subTotalDiscount = calculator.forSubTotal(subTotal);
  const afterSubTotalDiscount = roundMoney(subTotal - subTotalDiscount.amount);
  const shippingDiscount = calculator.forShipping(
    shippingRate,
    afterSubTotalDiscount,
  );
  const shipping = roundMoney(shippingRate - shippingDiscount.amount);
  const beforeTotalDiscount = roundMoney(
    afterSubTotalDiscount + shipping + paymentFee,
  );
  const totalDiscount = calculator.forOrderTotal(
    beforeTotalDiscount,
    afterSubTotalDiscount,
  );
  return {
    totals: orderTotals({
      subTotal,
      subTotalDiscount: subTotalDiscount.amount,
      shipping,
      paymentFee,
      discount: totalDiscount.amount,
    }),
    applied: [
      ...subTotalDiscount.applied,
      ...shippingDiscount.applied,
      ...totalDiscount.applied,
    ],
  };
}
