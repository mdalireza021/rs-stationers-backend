import type { shippingMethods } from '../../../database/schema/shipping.js';

/** A shipping method (a row of `shipping_methods`). */
export type ShippingMethod = typeof shippingMethods.$inferSelect;
