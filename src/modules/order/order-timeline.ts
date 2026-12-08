import { OrderStatus, ShippingStatus } from './order-status.js';
import type { Order } from './schemas/order.schema.js';

/** The one status a customer sees, worked out from the stored statuses. */
export enum CustomerOrderStatus {
  OrderPlaced = 'OrderPlaced',
  Confirmed = 'Confirmed',
  Processing = 'Processing',
  Delivering = 'Delivering',
  Delivered = 'Delivered',
  Cancelled = 'Cancelled',
}

export const CUSTOMER_STATUS_NAMES: Readonly<
  Record<CustomerOrderStatus, string>
> = {
  [CustomerOrderStatus.OrderPlaced]: 'Order Placed',
  [CustomerOrderStatus.Confirmed]: 'Confirmed',
  [CustomerOrderStatus.Processing]: 'Processing',
  [CustomerOrderStatus.Delivering]: 'Delivering',
  [CustomerOrderStatus.Delivered]: 'Delivered',
  [CustomerOrderStatus.Cancelled]: 'Cancelled',
};

export interface StatusStep {
  status: CustomerOrderStatus;
  /** Null for a step not reached, or reached before its date was recorded. */
  date: Date | null;
  isCompleted: boolean;
}

export function customerStatusOf(order: Order): CustomerOrderStatus {
  if (order.orderStatus === OrderStatus.Cancelled) {
    return CustomerOrderStatus.Cancelled;
  }
  if (order.shippingStatus === ShippingStatus.Delivered) {
    return CustomerOrderStatus.Delivered;
  }
  if (order.shippingStatus === ShippingStatus.Shipped) {
    return CustomerOrderStatus.Delivering;
  }
  if (order.orderStatus === OrderStatus.Pending) {
    return CustomerOrderStatus.OrderPlaced;
  }
  return order.orderStatus === OrderStatus.Confirmed
    ? CustomerOrderStatus.Confirmed
    : CustomerOrderStatus.Processing;
}

/** The steps from placed to delivered, in order, with their dates. */
const stepDates = (order: Order) =>
  [
    [CustomerOrderStatus.OrderPlaced, order.createdAt ?? null],
    [CustomerOrderStatus.Confirmed, order.confirmedAt ?? null],
    [CustomerOrderStatus.Processing, order.processingAt ?? null],
    [CustomerOrderStatus.Delivering, order.shippedAt],
    [CustomerOrderStatus.Delivered, order.deliveredAt],
  ] as const;

/**
 * The order's timeline: every step for an active order; for a cancelled one,
 * the steps it has a date for, then Cancelled.
 */
export function statusHistoryOf(order: Order): StatusStep[] {
  const steps = stepDates(order);
  const current = customerStatusOf(order);
  if (current === CustomerOrderStatus.Cancelled) {
    return [
      ...steps.filter(
        ([status, date]) =>
          status === CustomerOrderStatus.OrderPlaced || date !== null,
      ),
      [CustomerOrderStatus.Cancelled, order.cancelledAt] as const,
    ].map(([status, date]) => ({ status, date, isCompleted: true }));
  }
  const reached = steps.findIndex(([status]) => status === current);
  return steps.map(([status, date], index) => ({
    status,
    date: index <= reached ? date : null,
    isCompleted: index <= reached,
  }));
}
