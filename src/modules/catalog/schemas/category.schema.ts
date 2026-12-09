import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { categories } from '../../../database/schema/catalog.js';

/** A product category (a row of `categories`). */
export type Category = WithOptionalTimestamps<typeof categories.$inferSelect>;
