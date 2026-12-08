import { PaymentStatus } from '../payment/payment-status.js';
import {
  editability,
  isCancellableByCustomer,
  OrderAction,
  type OrderActionContext,
  type OrderState,
  transition,
} from './order-state.js';
import { OrderStatus, ShippingStatus } from './order-status.js';

const now = new Date('2026-12-04T12:00:00Z');
const store: OrderActionContext = {
  now,
  paidOnDelivery: true,
  byCustomer: false,
};
const customer: OrderActionContext = { ...store, byCustomer: true };

const placed: OrderState = {
  orderStatus: OrderStatus.Pending,
  paymentStatus: PaymentStatus.Pending,
  shippingStatus: ShippingStatus.NotYetShipped,
};
const confirmed: OrderState = {
  ...placed,
  orderStatus: OrderStatus.Confirmed,
};
const processing: OrderState = {
  ...placed,
  orderStatus: OrderStatus.Processing,
};
const shipped: OrderState = {
  ...processing,
  shippingStatus: ShippingStatus.Shipped,
};
const paid: OrderState = { ...placed, paymentStatus: PaymentStatus.Paid };

const errorOf = (
  state: OrderState,
  action: OrderAction,
  context = store,
): string | null => {
  const result = transition(state, action, context);
  return result.ok ? null : result.error;
};

describe('order state', () => {
  it('confirms a pending order once, recording when', () => {
    expect(transition(placed, OrderAction.Confirm, store)).toEqual({
      ok: true,
      change: {
        state: confirmed,
        timestamps: { confirmedAt: now },
        note: 'The order has been confirmed',
        releasesStock: false,
      },
    });
    expect(errorOf(confirmed, OrderAction.Confirm)).toBe(
      'The order has already been confirmed',
    );
  });

  it('processes only a confirmed order, recording when', () => {
    expect(transition(confirmed, OrderAction.Process, store)).toEqual({
      ok: true,
      change: {
        state: processing,
        timestamps: { processingAt: now },
        note: 'The order is being processed',
        releasesStock: false,
      },
    });
    expect(errorOf(placed, OrderAction.Process)).toBe(
      'Confirm the order before processing it',
    );
    expect(errorOf(processing, OrderAction.Process)).toBe(
      'The order is already being processed',
    );
  });

  it('ships only an order being processed, once', () => {
    expect(transition(processing, OrderAction.Ship, store)).toEqual({
      ok: true,
      change: {
        state: shipped,
        timestamps: { shippedAt: now },
        note: 'The order has been shipped',
        releasesStock: false,
      },
    });
    for (const state of [placed, confirmed]) {
      expect(errorOf(state, OrderAction.Ship)).toBe(
        'Start processing the order before shipping it',
      );
    }
    expect(errorOf(shipped, OrderAction.Ship)).toBe(
      'The order has already been shipped',
    );
  });

  it('delivers a shipped cash on delivery order as paid, which completes it', () => {
    expect(transition(shipped, OrderAction.Deliver, store)).toEqual({
      ok: true,
      change: {
        state: {
          orderStatus: OrderStatus.Complete,
          paymentStatus: PaymentStatus.Paid,
          shippingStatus: ShippingStatus.Delivered,
        },
        timestamps: { deliveredAt: now, paidAt: now },
        note: 'The order has been delivered and paid for in cash',
        releasesStock: false,
      },
    });
  });

  it('delivers an order paid another way without collecting again', () => {
    const result = transition(shipped, OrderAction.Deliver, {
      ...store,
      paidOnDelivery: false,
    });
    expect(result).toEqual({
      ok: true,
      change: {
        state: { ...shipped, shippingStatus: ShippingStatus.Delivered },
        timestamps: { deliveredAt: now },
        note: 'The order has been delivered',
        releasesStock: false,
      },
    });
  });

  it('delivers only a shipped order', () => {
    expect(errorOf(placed, OrderAction.Deliver)).toBe(
      'The order has not been shipped yet',
    );
    const delivered = {
      ...shipped,
      shippingStatus: ShippingStatus.Delivered,
    };
    expect(errorOf(delivered, OrderAction.Deliver)).toBe(
      'The order has already been delivered',
    );
  });

  it('marks a pending payment paid, completing a delivered order', () => {
    expect(transition(placed, OrderAction.MarkPaid, store)).toMatchObject({
      ok: true,
      change: { state: paid, timestamps: { paidAt: now } },
    });
    const deliveredUnpaid: OrderState = {
      ...shipped,
      shippingStatus: ShippingStatus.Delivered,
    };
    expect(
      transition(deliveredUnpaid, OrderAction.MarkPaid, store),
    ).toMatchObject({
      ok: true,
      change: { state: { orderStatus: OrderStatus.Complete } },
    });
    expect(errorOf(paid, OrderAction.MarkPaid)).toBe(
      'The order has already been paid',
    );
  });

  it('cancels before shipping and payment, voiding the payment and releasing the stock', () => {
    expect(transition(processing, OrderAction.Cancel, store)).toEqual({
      ok: true,
      change: {
        state: {
          orderStatus: OrderStatus.Cancelled,
          paymentStatus: PaymentStatus.Voided,
          shippingStatus: ShippingStatus.NotYetShipped,
        },
        timestamps: { cancelledAt: now },
        note: 'The store cancelled the order',
        releasesStock: true,
      },
    });
    expect(errorOf(shipped, OrderAction.Cancel)).toBe(
      'A shipped order cannot be cancelled',
    );
    expect(errorOf(paid, OrderAction.Cancel)).toBe(
      'A paid order cannot be cancelled',
    );
  });

  it('returns a shipped, unpaid order: cancelled, voided, back in stock', () => {
    expect(transition(shipped, OrderAction.Return, store)).toEqual({
      ok: true,
      change: {
        state: {
          orderStatus: OrderStatus.Cancelled,
          paymentStatus: PaymentStatus.Voided,
          shippingStatus: ShippingStatus.Shipped,
        },
        timestamps: { cancelledAt: now, returnedAt: now },
        note: 'Delivery refused; the order came back to the store',
        releasesStock: true,
      },
    });
  });

  it('returns only a shipped order that was neither delivered nor paid', () => {
    expect(errorOf(processing, OrderAction.Return)).toBe(
      'The order has not been shipped; cancel it instead',
    );
    expect(
      errorOf(
        { ...shipped, shippingStatus: ShippingStatus.Delivered },
        OrderAction.Return,
      ),
    ).toBe('A delivered order cannot be returned');
    expect(
      errorOf(
        { ...shipped, paymentStatus: PaymentStatus.Paid },
        OrderAction.Return,
      ),
    ).toBe('A paid order cannot be returned');
    expect(errorOf(shipped, OrderAction.Return, customer)).toBe(
      'Only the store can do this',
    );
  });

  it('lets the customer only cancel, and only while the order is pending', () => {
    expect(transition(placed, OrderAction.Cancel, customer)).toMatchObject({
      ok: true,
      change: { note: 'The customer cancelled the order', releasesStock: true },
    });
    expect(errorOf(processing, OrderAction.Cancel, customer)).toBe(
      'The store has already confirmed the order; contact the store to cancel it',
    );
    expect(isCancellableByCustomer(confirmed)).toBe(false);
    expect(errorOf(placed, OrderAction.Ship, customer)).toBe(
      'Only the store can do this',
    );
    expect(isCancellableByCustomer(placed)).toBe(true);
    expect(isCancellableByCustomer(processing)).toBe(false);
    expect(isCancellableByCustomer(paid)).toBe(false);
  });

  it('changes nothing about a cancelled or complete order', () => {
    const cancelled = { ...placed, orderStatus: OrderStatus.Cancelled };
    const complete = { ...placed, orderStatus: OrderStatus.Complete };
    for (const action of Object.values(OrderAction)) {
      expect(errorOf(cancelled, action)).toBe('The order has been cancelled');
      expect(errorOf(complete, action)).toBe('The order is complete');
    }
    expect(isCancellableByCustomer(cancelled)).toBe(false);
  });
});

describe('editability', () => {
  it('allows editing before the order ships or is paid', () => {
    expect(editability(placed)).toEqual({ editable: true });
    expect(editability(confirmed)).toEqual({ editable: true });
    expect(editability(processing)).toEqual({ editable: true });
  });

  it('refuses shipped, paid, complete and cancelled orders', () => {
    const reason = (state: OrderState) => {
      const result = editability(state);
      return result.editable ? null : result.reason;
    };
    expect(reason(shipped)).toBe('A shipped order cannot be edited');
    expect(reason(paid)).toBe('A paid order cannot be edited');
    expect(
      reason({
        orderStatus: OrderStatus.Complete,
        paymentStatus: PaymentStatus.Paid,
        shippingStatus: ShippingStatus.Delivered,
      }),
    ).toBe('The order is complete');
    expect(
      reason({
        ...placed,
        orderStatus: OrderStatus.Cancelled,
        paymentStatus: PaymentStatus.Voided,
      }),
    ).toBe('The order has been cancelled');
  });
});
