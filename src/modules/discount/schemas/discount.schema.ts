import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { discounts } from '../../../database/schema/discount.js';

/** A discount or coupon (a row of `discounts`). */
export type Discount = WithOptionalTimestamps<typeof discounts.$inferSelect>;
