import { RevokedToken } from '../modules/auth/schemas/revoked-token.schema.js';
import { Category } from '../modules/catalog/schemas/category.schema.js';
import { Manufacturer } from '../modules/catalog/schemas/manufacturer.schema.js';
import { Product } from '../modules/catalog/schemas/product.schema.js';
import { Counter } from '../database/schemas/counter.schema.js';
import { Customer } from '../modules/customer/schemas/customer.schema.js';
import { City } from '../modules/directory/schemas/city.schema.js';
import { District } from '../modules/directory/schemas/district.schema.js';
import { ShoppingCartItem } from '../modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import { ShippingMethod } from '../modules/shipping/schemas/shipping-method.schema.js';
import { ShippingRate } from '../modules/shipping/schemas/shipping-rate.schema.js';
import { Order } from '../modules/order/schemas/order.schema.js';
import { CartState } from '../modules/discount/schemas/cart-state.schema.js';
import { DiscountUsage } from '../modules/discount/schemas/discount-usage.schema.js';
import { Discount } from '../modules/discount/schemas/discount.schema.js';
import { ActivityLog } from '../modules/activity-log/schemas/activity-log.schema.js';
import { QueuedEmail } from '../modules/email/schemas/queued-email.schema.js';
import { RateLimit } from '../modules/rate-limit/schemas/rate-limit.schema.js';
import { Topic } from '../modules/topic/schemas/topic.schema.js';
import { HomeSlider } from '../modules/home/schemas/home-slider.schema.js';
import { MessageTemplateRecord } from '../modules/email/schemas/message-template.schema.js';
import { MobileDevice } from '../modules/mobile-api/schemas/mobile-device.schema.js';

/**
 * Models whose schema indexes must exist: unique keys, TTL expiry and catalog
 * search. `db:indexes` builds them, and the integration tests check them.
 */
export const INDEXED_MODELS: readonly string[] = [
  Customer.name,
  Counter.name,
  RevokedToken.name,
  Product.name,
  Manufacturer.name,
  Category.name,
  ShoppingCartItem.name,
  District.name,
  City.name,
  ShippingMethod.name,
  ShippingRate.name,
  Order.name,
  Discount.name,
  DiscountUsage.name,
  CartState.name,
  RateLimit.name,
  QueuedEmail.name,
  ActivityLog.name,
  Topic.name,
  HomeSlider.name,
  MessageTemplateRecord.name,
  MobileDevice.name,
];
