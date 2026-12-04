import { Module } from '@nestjs/common';
import { CashOnDeliveryPaymentMethod } from './cash-on-delivery.payment-method.js';
import { PAYMENT_METHODS, type PaymentMethod } from './payment-method.js';
import { PaymentService } from './payment.service.js';

/** Payment methods. Register a new one in `PAYMENT_METHODS`. */
@Module({
  providers: [
    CashOnDeliveryPaymentMethod,
    {
      provide: PAYMENT_METHODS,
      useFactory: (
        cashOnDelivery: CashOnDeliveryPaymentMethod,
      ): PaymentMethod[] => [cashOnDelivery],
      inject: [CashOnDeliveryPaymentMethod],
    },
    PaymentService,
  ],
  exports: [PaymentService],
})
export class PaymentModule {}
