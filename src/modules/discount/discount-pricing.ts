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

/** A shipping rate less the shopper's shipping discount. */
export const discountedRate = (
  calculator: DiscountCalculator,
  rate: number,
  subTotal: number,
): number => roundMoney(rate - calculator.forShipping(rate, subTotal).amount);

/**
 * The order's totals with the subtotal, shipping and order total discounts,
 * in that order, and what each discount took off.
 */
export function discountedTotals(
  calculator: DiscountCalculator,
  parts: { subTotal: number; shippingRate: number; paymentFee: number },
): { totals: OrderTotals; applied: AppliedDiscount[] } {
  const { subTotal, shippingRate, paymentFee } = parts;
  const subTotalDiscount = calculator.forSubTotal(subTotal);
  const shippingDiscount = calculator.forShipping(shippingRate, subTotal);
  const shipping = roundMoney(shippingRate - shippingDiscount.amount);
  const beforeTotalDiscount = roundMoney(
    subTotal - subTotalDiscount.amount + shipping + paymentFee,
  );
  const totalDiscount = calculator.forOrderTotal(beforeTotalDiscount, subTotal);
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
