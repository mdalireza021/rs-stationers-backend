import { DEFAULT_STORE_SETTINGS } from '../settings/store-settings.js';
import {
  CASH_ON_DELIVERY,
  CashOnDeliveryPaymentMethod,
} from './cash-on-delivery.payment-method.js';
import { PaymentStatus } from './payment-status.js';
import { PaymentService } from './payment.service.js';

describe('PaymentService', () => {
  const cashOnDelivery = new CashOnDeliveryPaymentMethod();
  const service = new PaymentService([cashOnDelivery]);

  it('finds a method by its system name', () => {
    expect(service.find(CASH_ON_DELIVERY)).toBe(cashOnDelivery);
    expect(service.find('Payments.Manual')).toBeNull();
    expect(service.systemNames()).toEqual(['Payments.CashOnDelivery']);
  });
});

describe('CashOnDeliveryPaymentMethod', () => {
  const method = new CashOnDeliveryPaymentMethod();

  it("charges the store's cash on delivery fee", () => {
    expect(method.additionalFee(DEFAULT_STORE_SETTINGS)).toBe(0);
    expect(
      method.additionalFee({ ...DEFAULT_STORE_SETTINGS, codAdditionalFee: 25 }),
    ).toBe(25);
  });

  it('collects nothing when the order is placed', async () => {
    await expect(method.processPayment()).resolves.toEqual({
      paymentStatus: PaymentStatus.Pending,
    });
    expect(method.paidOnDelivery).toBe(true);
  });
});
