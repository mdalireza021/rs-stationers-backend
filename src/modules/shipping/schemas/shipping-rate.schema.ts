import type { shippingRates } from '../../../database/schema/shipping.js';

/** A shipping rate for a method and place (a row of `shipping_rates`). */
export type ShippingRate = typeof shippingRates.$inferSelect;
