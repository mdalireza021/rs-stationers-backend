import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { manufacturers } from '../../../database/schema/catalog.js';

/** A brand (a row of `manufacturers`). */
export type Manufacturer = WithOptionalTimestamps<
  typeof manufacturers.$inferSelect
>;
