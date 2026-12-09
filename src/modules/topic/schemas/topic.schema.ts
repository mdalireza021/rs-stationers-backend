import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { topics } from '../../../database/schema/content.js';

/** An information page (a row of `topics`). */
export type Topic = WithOptionalTimestamps<typeof topics.$inferSelect>;
