import { PaymentStatus } from '../payment/payment-status.js';
import { OrderStatus, ShippingStatus } from './order-status.js';

/** The three statuses of an order, which change together. */
export interface OrderState {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingStatus: ShippingStatus;
}

/** What can be done to a placed order. */
export enum OrderAction {
  Confirm = 'confirm',
  Process = 'process',
  Ship = 'ship',
  Deliver = 'deliver',
  MarkPaid = 'markPaid',
  Cancel = 'cancel',
  /** Delivery was refused and the parcel came back (cash on delivery). */
  Return = 'return',
}

/** Dates an action records; each is set once, by the action it names. */
export type OrderTimestamps = Partial<
  Record<
    | 'confirmedAt'
    | 'processingAt'
    | 'paidAt'
    | 'shippedAt'
    | 'deliveredAt'
    | 'cancelledAt'
    | 'returnedAt',
    Date
  >
>;

/** What an allowed action changes. */
export interface OrderChange {
  state: OrderState;
  timestamps: OrderTimestamps;
  /** For the order's history. */
  note: string;
  /** Whether the items go back into stock: cancelled or returned. */
  releasesStock: boolean;
}

export type OrderTransition =
  { ok: true; change: OrderChange } | { ok: false; error: string };

export interface OrderActionContext {
  now: Date;
  /** The order's payment method collects the money on delivery (COD). */
  paidOnDelivery: boolean;
  /** The customer, not the store, is acting: they may only cancel. */
  byCustomer: boolean;
}

/** How an action reads in "The order cannot be ..." */
export const ACTION_DONE: Readonly<Record<OrderAction, string>> = {
  [OrderAction.Confirm]: 'confirmed',
  [OrderAction.Process]: 'processed',
  [OrderAction.Ship]: 'shipped',
  [OrderAction.Deliver]: 'marked as delivered',
  [OrderAction.MarkPaid]: 'marked as paid',
  [OrderAction.Cancel]: 'cancelled',
  [OrderAction.Return]: 'returned',
};

const refuse = (error: string): OrderTransition => ({ ok: false, error });

/** Delivered and paid is complete; otherwise it stays as it is. */
function settle(state: OrderState): OrderState {
  return state.shippingStatus === ShippingStatus.Delivered &&
    state.paymentStatus === PaymentStatus.Paid
    ? { ...state, orderStatus: OrderStatus.Complete }
    : state;
}

/**
 * Works out what an action does to an order in this state, or why it is not
 * allowed, as nopCommerce's order processing rules:
 *
 * - confirm: Pending → Confirmed.
 * - process: Confirmed → Processing.
 * - ship: Processing and not yet shipped → Shipped.
 * - deliver: Shipped → Delivered. Cash on delivery is paid then too.
 * - mark paid: pending payment → Paid.
 * - cancel: only before it ships and is paid; the stock goes back and the
 *   payment is voided. A customer can cancel only while it is Pending.
 * - return: shipped, not delivered and not paid, e.g. the customer refused a
 *   cash on delivery parcel. It is cancelled as above, once it is back.
 *
 * Delivered and paid makes the order Complete. Nothing changes a Complete or
 * Cancelled order. Pure, so every rule is unit tested.
 */
export function transition(
  state: OrderState,
  action: OrderAction,
  context: OrderActionContext,
): OrderTransition {
  const { now } = context;
  if (state.orderStatus === OrderStatus.Cancelled) {
    return refuse('The order has been cancelled');
  }
  if (state.orderStatus === OrderStatus.Complete) {
    return refuse('The order is complete');
  }
  if (context.byCustomer && action !== OrderAction.Cancel) {
    return refuse('Only the store can do this');
  }

  switch (action) {
    case OrderAction.Confirm:
      if (state.orderStatus !== OrderStatus.Pending) {
        return refuse('The order has already been confirmed');
      }
      return allow(
        { ...state, orderStatus: OrderStatus.Confirmed },
        { confirmedAt: now },
        'The order has been confirmed',
      );

    case OrderAction.Process:
      if (state.orderStatus === OrderStatus.Pending) {
        return refuse('Confirm the order before processing it');
      }
      if (state.orderStatus !== OrderStatus.Confirmed) {
        return refuse('The order is already being processed');
      }
      return allow(
        { ...state, orderStatus: OrderStatus.Processing },
        { processingAt: now },
        'The order is being processed',
      );

    case OrderAction.Ship:
      if (state.shippingStatus !== ShippingStatus.NotYetShipped) {
        return refuse('The order has already been shipped');
      }
      if (state.orderStatus !== OrderStatus.Processing) {
        return refuse('Start processing the order before shipping it');
      }
      return allow(
        { ...state, shippingStatus: ShippingStatus.Shipped },
        { shippedAt: now },
        'The order has been shipped',
      );

    case OrderAction.Deliver: {
      if (state.shippingStatus === ShippingStatus.NotYetShipped) {
        return refuse('The order has not been shipped yet');
      }
      if (state.shippingStatus === ShippingStatus.Delivered) {
        return refuse('The order has already been delivered');
      }
      const collected =
        context.paidOnDelivery && state.paymentStatus === PaymentStatus.Pending;
      return allow(
        {
          ...state,
          shippingStatus: ShippingStatus.Delivered,
          paymentStatus: collected ? PaymentStatus.Paid : state.paymentStatus,
        },
        collected ? { deliveredAt: now, paidAt: now } : { deliveredAt: now },
        collected
          ? 'The order has been delivered and paid for in cash'
          : 'The order has been delivered',
      );
    }

    case OrderAction.MarkPaid:
      if (state.paymentStatus !== PaymentStatus.Pending) {
        return refuse('The order has already been paid');
      }
      return allow(
        { ...state, paymentStatus: PaymentStatus.Paid },
        { paidAt: now },
        'The order has been marked as paid',
      );

    case OrderAction.Cancel:
      if (state.shippingStatus !== ShippingStatus.NotYetShipped) {
        return refuse('A shipped order cannot be cancelled');
      }
      if (state.paymentStatus === PaymentStatus.Paid) {
        return refuse('A paid order cannot be cancelled');
      }
      if (context.byCustomer && state.orderStatus !== OrderStatus.Pending) {
        return refuse(
          'The store has already confirmed the order; contact the store to cancel it',
        );
      }
      return {
        ok: true,
        change: {
          state: {
            ...state,
            orderStatus: OrderStatus.Cancelled,
            paymentStatus: PaymentStatus.Voided,
          },
          timestamps: { cancelledAt: now },
          note: context.byCustomer
            ? 'The customer cancelled the order'
            : 'The store cancelled the order',
          releasesStock: true,
        },
      };

    case OrderAction.Return:
      if (state.shippingStatus === ShippingStatus.NotYetShipped) {
        return refuse('The order has not been shipped; cancel it instead');
      }
      if (state.shippingStatus === ShippingStatus.Delivered) {
        return refuse('A delivered order cannot be returned');
      }
      if (state.paymentStatus !== PaymentStatus.Pending) {
        return refuse('A paid order cannot be returned');
      }
      return {
        ok: true,
        change: {
          state: {
            ...state,
            orderStatus: OrderStatus.Cancelled,
            paymentStatus: PaymentStatus.Voided,
          },
          timestamps: { cancelledAt: now, returnedAt: now },
          note: 'Delivery refused; the order came back to the store',
          releasesStock: true,
        },
      };
  }
}

function allow(
  state: OrderState,
  timestamps: OrderTimestamps,
  note: string,
): OrderTransition {
  return {
    ok: true,
    change: { state: settle(state), timestamps, note, releasesStock: false },
  };
}

/** Whether the customer may still cancel the order themselves. */
export function isCancellableByCustomer(state: OrderState): boolean {
  return transition(state, OrderAction.Cancel, {
    now: new Date(0),
    paidOnDelivery: false,
    byCustomer: true,
  }).ok;
}

/** Whether an administrator may edit the order's items and addresses. */
export type OrderEditability =
  { editable: true } | { editable: false; reason: string };

/**
 * An order can be edited while it is Pending, Confirmed or Processing, not
 * shipped and not paid: before the parcel leaves and before money changed hands, so the
 * stock and the amount to collect can still follow the edit.
 */
export function editability(state: OrderState): OrderEditability {
  if (state.orderStatus === OrderStatus.Cancelled) {
    return { editable: false, reason: 'The order has been cancelled' };
  }
  if (state.orderStatus === OrderStatus.Complete) {
    return { editable: false, reason: 'The order is complete' };
  }
  if (state.shippingStatus !== ShippingStatus.NotYetShipped) {
    return { editable: false, reason: 'A shipped order cannot be edited' };
  }
  if (state.paymentStatus !== PaymentStatus.Pending) {
    return { editable: false, reason: 'A paid order cannot be edited' };
  }
  return { editable: true };
}

/** The states `editability` allows, as a query filter. */
export const EDITABLE_STATE = {
  orderStatus: {
    $in: [OrderStatus.Pending, OrderStatus.Confirmed, OrderStatus.Processing],
  },
  shippingStatus: ShippingStatus.NotYetShipped,
  paymentStatus: PaymentStatus.Pending,
} as const;
