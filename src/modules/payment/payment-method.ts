import type { StoreSettings } from '../settings/store-settings.js';
import type { PaymentStatus } from './payment-status.js';

/** What a payment method is asked to collect when an order is placed. */
export interface PaymentRequest {
  customOrderNumber: string;
  /** In Taka, the payment method's fee included. */
  orderTotal: number;
}

export interface ProcessPaymentResult {
  /** The order's payment status once it is placed. */
  paymentStatus: PaymentStatus;
}

/**
 * A way to pay for an order, as nopCommerce's payment method plugins. Cash
 * on delivery is the only one; an online gateway (e.g. SSLCommerz) is added
 * by implementing this and registering it in `PaymentModule`.
 */
export interface PaymentMethod {
  /** Stable id clients send and orders store, e.g. `Payments.CashOnDelivery`. */
  readonly systemName: string;
  /** For display, e.g. `Cash on delivery`. */
  readonly name: string;
  /** Whether the money is collected when the order is delivered. */
  readonly paidOnDelivery: boolean;

  /** Fee added to the order total for paying this way, in Taka. */
  additionalFee(settings: StoreSettings): number;

  /** Collects the payment, or sets it up, when the order is placed. */
  processPayment(request: PaymentRequest): Promise<ProcessPaymentResult>;
}

/** Injection token for every registered `PaymentMethod`. */
export const PAYMENT_METHODS = Symbol('PAYMENT_METHODS');
