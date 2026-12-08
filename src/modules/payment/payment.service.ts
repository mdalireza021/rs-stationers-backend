import { Inject, Injectable } from '@nestjs/common';
import { PAYMENT_METHODS, type PaymentMethod } from './payment-method.js';

/** The registered payment methods, as nopCommerce's payment service. */
@Injectable()
export class PaymentService {
  constructor(
    @Inject(PAYMENT_METHODS) private readonly methods: readonly PaymentMethod[],
  ) {}

  /** The method with this system name; null when there is none. */
  find(systemName: string): PaymentMethod | null {
    return (
      this.methods.find((method) => method.systemName === systemName) ?? null
    );
  }

  /** The system names customers can choose from. */
  systemNames(): string[] {
    return this.methods.map((method) => method.systemName);
  }
}
