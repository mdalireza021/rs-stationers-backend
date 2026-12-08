import { Injectable } from '@nestjs/common';
import { roundMoney } from '../catalog/price.formatter.js';
import type { StoreSettings } from '../settings/store-settings.js';
import type { PaymentMethod, ProcessPaymentResult } from './payment-method.js';
import { PaymentStatus } from './payment-status.js';

export const CASH_ON_DELIVERY = 'Payments.CashOnDelivery';

/**
 * The customer pays the courier in cash. Nothing is collected when the order
 * is placed: the payment stays pending until the order is delivered.
 */
@Injectable()
export class CashOnDeliveryPaymentMethod implements PaymentMethod {
  readonly systemName = CASH_ON_DELIVERY;
  readonly name = 'Cash on delivery';
  readonly paidOnDelivery = true;

  /** The store's `codAdditionalFee` setting. */
  additionalFee(settings: StoreSettings): number {
    return roundMoney(settings.codAdditionalFee);
  }

  processPayment(): Promise<ProcessPaymentResult> {
    return Promise.resolve({ paymentStatus: PaymentStatus.Pending });
  }
}
