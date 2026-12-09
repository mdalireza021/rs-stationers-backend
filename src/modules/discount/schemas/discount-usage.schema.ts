import type { discountUsageHistory } from '../../../database/schema/discount.js';

/** One use of a discount by an order (a row of `discount_usage_history`). */
export type DiscountUsage = Omit<
  typeof discountUsageHistory.$inferSelect,
  'id'
>;
