import type { CouponPreview } from '../coupon/coupon-validation.service.js';
import type { Customer } from '../customer/schemas/customer.schema.js';
import type { PaymentMethod } from '../payment/payment-method.js';
import type { OrderTotals } from '../pricing/order-totals.js';
import type { ResolvedShipping } from '../shipping/shipping-resolver.service.js';
import type { CartOwner } from '../shopping-cart/cart-owner.js';
import type {
  OrderAddress,
  OrderDiscount,
  OrderItem,
} from './schemas/order.schema.js';

/** A cart line as it will be ordered. */
export interface PlannedLine {
  /** The cart line it comes from, removed when the order is placed. */
  cartLineId: number;
  item: OrderItem;
}

/**
 * Everything an order would be if placed now, worked out from the cart and
 * the checkout form: the summary shows it, and confirming places it.
 */
export interface CheckoutPlan {
  owner: CartOwner;
  /** Null for a guest. */
  customer: Customer | null;
  lines: PlannedLine[];
  shippingAddress: OrderAddress;
  billingAddress: OrderAddress;
  /** The district's method, at its charge before free shipping. */
  shipping: ResolvedShipping;
  freeShipping: boolean;
  paymentMethod: PaymentMethod;
  totals: OrderTotals;
  /** The discounts in `totals` and the lines, and what each took off. */
  discounts: OrderDiscount[];
  customerNote: string | null;
  /** The coupon in `totals`; null without one. */
  coupon: CouponPreview | null;
}
