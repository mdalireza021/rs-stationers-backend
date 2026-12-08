/** Where an order is in its life, as nopCommerce's order status. */
export enum OrderStatus {
  /** Placed; the store has not started on it. */
  Pending = 'Pending',
  /** The store accepted it; nothing is packed yet. */
  Confirmed = 'Confirmed',
  /** Being packed or on its way. */
  Processing = 'Processing',
  /** Delivered and paid. */
  Complete = 'Complete',
  Cancelled = 'Cancelled',
}

/** Where the parcel is, as nopCommerce's shipping status. */
export enum ShippingStatus {
  NotYetShipped = 'NotYetShipped',
  Shipped = 'Shipped',
  Delivered = 'Delivered',
}
