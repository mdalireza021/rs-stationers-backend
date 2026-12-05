import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import { DiscountLimitation, DiscountType } from './discount-type.js';
import type { Discount } from './schemas/discount.schema.js';

/**
 * The discount engine, as nopCommerce's discount and price calculation:
 * which discounts a shopper may use, and how much each takes off. Pure, so
 * the product page, the cart, checkout and the order agree.
 */

/** One discount's part of a reduction, in Taka. */
export interface AppliedDiscount {
  discount: Discount;
  amount: number;
}

/** The reduction of one amount: the discounts that make it, and their sum. */
export interface PreferredDiscount {
  applied: AppliedDiscount[];
  amount: number;
}

export const noDiscount = (): PreferredDiscount => ({ applied: [], amount: 0 });

/** Who is shopping, as far as discounts care. */
export interface DiscountShopper {
  /** Null for a guest. */
  customerId: number | null;
  roles: readonly string[];
  /** The coupon codes they applied, upper case. */
  couponCodes: readonly string[];
  /** How often they used each per-customer discount, by `discountId`. */
  customerUses: ReadonlyMap<number, number>;
}

/** A guest without coupon codes: the discounts anyone gets. */
export const ANYONE: DiscountShopper = Object.freeze({
  customerId: null,
  roles: [],
  couponCodes: [],
  customerUses: new Map<number, number>(),
});

export const DISCOUNT_NOT_ACTIVE = 'The discount is not active';
export const DISCOUNT_NOT_STARTED = 'The discount has not started yet';
export const DISCOUNT_EXPIRED = 'The discount has expired';
export const DISCOUNT_NEEDS_COUPON = 'Apply its coupon code to use it';
export const DISCOUNT_NEEDS_SIGN_IN = 'Sign in to use this discount';
export const DISCOUNT_NOT_FOR_ACCOUNT =
  'The discount is not available to your account';
export const DISCOUNT_USED_UP = 'The discount has been used up';

/**
 * Why the shopper cannot use the discount now, or null when they can. The
 * minimum subtotal is left to the calculator, which knows the cart.
 */
export function ineligibility(
  discount: Discount,
  shopper: DiscountShopper,
  now: Date,
): string | null {
  if (!discount.active) return DISCOUNT_NOT_ACTIVE;
  if (discount.startDate && discount.startDate > now) {
    return DISCOUNT_NOT_STARTED;
  }
  if (discount.endDate && discount.endDate < now) return DISCOUNT_EXPIRED;
  if (
    discount.requiresCouponCode &&
    (discount.couponCode === null ||
      !shopper.couponCodes.includes(discount.couponCode))
  ) {
    return DISCOUNT_NEEDS_COUPON;
  }
  if (
    discount.customerRoles.length > 0 &&
    !discount.customerRoles.some((role) => shopper.roles.includes(role))
  ) {
    return shopper.customerId === null
      ? DISCOUNT_NEEDS_SIGN_IN
      : DISCOUNT_NOT_FOR_ACCOUNT;
  }
  switch (discount.discountLimitation) {
    case DiscountLimitation.NTimesOnly:
      return discount.usageCount >= discount.limitationTimes
        ? DISCOUNT_USED_UP
        : null;
    case DiscountLimitation.NTimesPerCustomer: {
      if (shopper.customerId === null) return DISCOUNT_NEEDS_SIGN_IN;
      const uses = shopper.customerUses.get(discount.discountId) ?? 0;
      if (uses < discount.limitationTimes) return null;
      return discount.limitationTimes === 1
        ? 'You have already used this discount'
        : `You have already used this discount ${discount.limitationTimes} times`;
    }
    default:
      return null;
  }
}

/** Whether the cart's subtotal reaches the discount's minimum, if it has one. */
export const meetsMinimumSubTotal = (
  discount: Discount,
  subTotal: number,
): boolean =>
  discount.minimumSubTotal === null || subTotal >= discount.minimumSubTotal;

/** Why the minimum subtotal is not met, or null. */
export function minimumSubTotalProblem(
  discount: Discount,
  subTotal: number,
): string | null {
  if (meetsMinimumSubTotal(discount, subTotal)) return null;
  const missing = roundMoney((discount.minimumSubTotal ?? 0) - subTotal);
  return `Add ${formatPrice(missing)} more to your cart to use this discount`;
}

/**
 * What the discount takes off `amount`: a percentage (at most its maximum)
 * or a fixed amount, never more than `amount` itself.
 */
export function discountValue(discount: Discount, amount: number): number {
  if (amount <= 0) return 0;
  let value = discount.usePercentage
    ? (amount * discount.discountPercentage) / 100
    : discount.discountAmount;
  if (discount.usePercentage && discount.maximumDiscountAmount !== null) {
    value = Math.min(value, discount.maximumDiscountAmount);
  }
  return roundMoney(Math.min(amount, Math.max(0, value)));
}

/**
 * The best reduction of `amount`, as nopCommerce's preferred discount: the
 * largest of each discount alone and of the cumulative ones added up (never
 * more than `amount`). On a tie, the fewest discounts, then the first.
 */
export function preferredDiscount(
  discounts: readonly Discount[],
  amount: number,
): PreferredDiscount {
  let best = noDiscount();
  for (const discount of discounts) {
    const value = discountValue(discount, amount);
    if (value > best.amount)
      best = { applied: [{ discount, amount: value }], amount: value };
  }

  const cumulative = discounts.filter((discount) => discount.isCumulative);
  if (cumulative.length > 1) {
    let left = roundMoney(Math.max(0, amount));
    const applied: AppliedDiscount[] = [];
    for (const discount of cumulative) {
      const value = Math.min(left, discountValue(discount, amount));
      if (value > 0) {
        applied.push({ discount, amount: value });
        left = roundMoney(left - value);
      }
    }
    const total = roundMoney(applied.reduce((sum, a) => sum + a.amount, 0));
    if (total > best.amount) best = { applied, amount: total };
  }
  return best;
}

/** What product discounts look at. */
export type DiscountedProduct = Pick<
  Product,
  'productId' | 'categoryIds' | 'manufacturerIds'
>;

/** Whether a product discount targets the product. */
export function targetsProduct(
  discount: Discount,
  product: DiscountedProduct,
): boolean {
  switch (discount.discountType) {
    case DiscountType.AssignedToSkus:
      return discount.productIds.includes(product.productId);
    case DiscountType.AssignedToCategories:
      return discount.categoryIds.some((id) =>
        product.categoryIds.includes(id),
      );
    case DiscountType.AssignedToManufacturers:
      return discount.manufacturerIds.some((id) =>
        product.manufacturerIds.includes(id),
      );
    default:
      return false;
  }
}

/**
 * The reductions a shopper gets, from the discounts they may use (see
 * `ineligibility`). Each level works on what the previous ones left, as
 * nopCommerce: product prices, then the subtotal, shipping and the total.
 */
export class DiscountCalculator {
  static readonly NONE = new DiscountCalculator([]);

  constructor(readonly discounts: readonly Discount[]) {}

  /** Off one unit of the product at this price. */
  forProduct(product: DiscountedProduct, unitPrice: number): PreferredDiscount {
    return preferredDiscount(
      this.discounts.filter((discount) => targetsProduct(discount, product)),
      unitPrice,
    );
  }

  /** Off the subtotal (the lines after product discounts). */
  forSubTotal(subTotal: number): PreferredDiscount {
    return this.forLevel(
      DiscountType.AssignedToOrderSubTotal,
      subTotal,
      subTotal,
    );
  }

  /**
   * Off a shipping rate, for a cart with this subtotal: after subtotal
   * discounts (see `discountedSubTotal`).
   */
  forShipping(rate: number, subTotal: number): PreferredDiscount {
    return this.forLevel(DiscountType.AssignedToShipping, rate, subTotal);
  }

  /**
   * Off the order total before it, for a cart with this subtotal: after
   * subtotal discounts (see `discountedSubTotal`).
   */
  forOrderTotal(total: number, subTotal: number): PreferredDiscount {
    return this.forLevel(DiscountType.AssignedToOrderTotal, total, subTotal);
  }

  private forLevel(
    type: DiscountType,
    amount: number,
    subTotal: number,
  ): PreferredDiscount {
    return preferredDiscount(
      this.discounts.filter(
        (discount) =>
          discount.discountType === type &&
          meetsMinimumSubTotal(discount, subTotal),
      ),
      amount,
    );
  }
}

/** A per-unit reduction for a whole line of `quantity` units. */
export const timesQuantity = (
  perUnit: PreferredDiscount,
  quantity: number,
): AppliedDiscount[] =>
  perUnit.applied.map(({ discount, amount }) => ({
    discount,
    amount: roundMoney(amount * quantity),
  }));

/** What each discount took off in all, in the order they first applied. */
export function totalsByDiscount(
  applied: readonly AppliedDiscount[],
): AppliedDiscount[] {
  const totals = new Map<number, AppliedDiscount>();
  for (const { discount, amount } of applied) {
    if (amount <= 0) continue;
    const total = totals.get(discount.discountId);
    totals.set(discount.discountId, {
      discount,
      amount: roundMoney((total?.amount ?? 0) + amount),
    });
  }
  return [...totals.values()];
}

/**
 * A price shown on product pages and lists, with the product's discount
 * taken off. The undiscounted price, or the old price if higher, becomes the
 * old price, so the page shows what the shopper saves.
 */
export function discountedPrice(
  calculator: DiscountCalculator,
  product: DiscountedProduct,
  price: number,
  oldPrice: number | null,
): { price: number; oldPrice: number | null } {
  const { amount } = calculator.forProduct(product, price);
  if (amount <= 0) return { price, oldPrice };
  return {
    price: roundMoney(price - amount),
    oldPrice: Math.max(oldPrice ?? 0, price),
  };
}
