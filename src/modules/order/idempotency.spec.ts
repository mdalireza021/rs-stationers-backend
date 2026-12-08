import { UnprocessableEntityException } from '@nestjs/common';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import {
  IDEMPOTENCY_KEY_REUSED_MESSAGE,
  requestHashOf,
  retriedOrder,
} from './idempotency.js';

describe('requestHashOf', () => {
  const form = {
    ShippingAddressId: 1,
    ShippingMethodId: 1,
    PaymentMethod: 'Payments.CashOnDelivery',
    CustomerNote: 'Please call first',
  };

  it('is the same for the same request, however it is written', () => {
    const hash = requestHashOf(form);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      requestHashOf({
        CustomerNote: ' Please call first ',
        PaymentMethod: 'Payments.CashOnDelivery',
        ShippingMethodId: 1,
        ShippingAddressId: 1,
        BillingAddressId: null,
        BillingAddress: undefined,
      }),
    ).toBe(hash);
  });

  it('differs for a different request, nested values included', () => {
    const hash = requestHashOf(form);
    expect(requestHashOf({ ...form, ShippingAddressId: 2 })).not.toBe(hash);
    expect(requestHashOf({ ...form, ExpectedTotal: 3320 })).not.toBe(hash);
    expect(
      requestHashOf({ ...form, ShippingAddress: { Area: 'Mirpur 10' } }),
    ).not.toBe(requestHashOf({ ...form, ShippingAddress: { Area: 'Banani' } }));
  });
});

describe('retriedOrder', () => {
  it('returns the order placed by the same request, or one placed before hashes', () => {
    const order = placedOrder({ requestHash: 'abc' });
    expect(retriedOrder(order, 'abc')).toBe(order);

    const older = placedOrder({ requestHash: null });
    expect(retriedOrder(older, 'anything')).toBe(older);
  });

  it('refuses a key used for another request', () => {
    expect(() =>
      retriedOrder(placedOrder({ requestHash: 'abc' }), 'def'),
    ).toThrow(
      new UnprocessableEntityException({
        message: IDEMPOTENCY_KEY_REUSED_MESSAGE,
        errors: [
          'Send a new Idempotency-Key for a new order, and the same body when retrying one',
        ],
      }),
    );
  });
});
