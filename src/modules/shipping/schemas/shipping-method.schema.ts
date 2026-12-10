import type {
  shippingMethods,
  shippingPriceHistory,
} from '../../../database/schema/shipping.js';

/** A shipping method (a row of `shipping_methods`). */
export type ShippingMethod = typeof shippingMethods.$inferSelect;

/** One charge a method has had (a row of `shipping_price_history`). */
export type ShippingPriceChange = typeof shippingPriceHistory.$inferSelect;

/** A district and the method that delivers to it. */
export interface DistrictMapping {
  districtId: number;
  shippingMethodId: number;
}
