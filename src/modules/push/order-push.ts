import { OrderAction } from '../order/order-state.js';

/** The moments of an order's life that send a push. */
export enum OrderPushEvent {
  Placed = 'placed',
  Confirmed = 'confirmed',
  Processing = 'processing',
  Shipped = 'shipped',
  Delivered = 'delivered',
  Cancelled = 'cancelled',
  Returned = 'returned',
}

export const ORDER_PUSH_EVENTS: readonly OrderPushEvent[] =
  Object.values(OrderPushEvent);

/** The wording of one order push; `{{orderNumber}}` and the like are filled in. */
export interface OrderPushMessage {
  title: string;
  body: string;
}

/** Used for an event an administrator has not reworded. */
export const DEFAULT_ORDER_MESSAGES: Readonly<
  Record<OrderPushEvent, OrderPushMessage>
> = Object.freeze({
  [OrderPushEvent.Placed]: {
    title: 'Order placed',
    body: "Thanks! We've received your order {{orderNumber}}.",
  },
  [OrderPushEvent.Confirmed]: {
    title: 'Order confirmed',
    body: 'Your order {{orderNumber}} is confirmed.',
  },
  [OrderPushEvent.Processing]: {
    title: 'Being prepared',
    body: "We're getting your order {{orderNumber}} ready.",
  },
  [OrderPushEvent.Shipped]: {
    title: 'On its way',
    body: 'Your order {{orderNumber}} has been shipped.',
  },
  [OrderPushEvent.Delivered]: {
    title: 'Delivered',
    body: 'Your order {{orderNumber}} was delivered. Enjoy!',
  },
  [OrderPushEvent.Cancelled]: {
    title: 'Order cancelled',
    body: 'Your order {{orderNumber}} has been cancelled.',
  },
  [OrderPushEvent.Returned]: {
    title: 'Order returned',
    body: 'Your order {{orderNumber}} was returned.',
  },
});

/** The placeholders an order push's title and body may use. */
export const ORDER_PLACEHOLDERS = [
  'orderNumber',
  'customerName',
  'total',
] as const;

export type OrderPlaceholder = (typeof ORDER_PLACEHOLDERS)[number];

export const isOrderPushEvent = (value: string): value is OrderPushEvent =>
  (ORDER_PUSH_EVENTS as readonly string[]).includes(value);

/** The push an action on an order sends; none for marking it paid. */
export function eventOfAction(action: OrderAction): OrderPushEvent | null {
  switch (action) {
    case OrderAction.Confirm:
      return OrderPushEvent.Confirmed;
    case OrderAction.Process:
      return OrderPushEvent.Processing;
    case OrderAction.Ship:
      return OrderPushEvent.Shipped;
    case OrderAction.Deliver:
      return OrderPushEvent.Delivered;
    case OrderAction.Cancel:
      return OrderPushEvent.Cancelled;
    case OrderAction.Return:
      return OrderPushEvent.Returned;
    default:
      return null;
  }
}

/**
 * Fills `{{name}}` placeholders. A placeholder that is unknown, or has no
 * value, stays as written, so a typo shows up instead of vanishing.
 */
export function renderPush(
  text: string,
  values: Partial<Record<string, string>>,
): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : value;
  });
}
