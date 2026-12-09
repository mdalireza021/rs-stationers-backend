import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { mobileDevices } from '../../../database/schema/system.js';

/** A registered app install (a row of `mobile_devices`). */
export type MobileDevice = WithOptionalTimestamps<
  typeof mobileDevices.$inferSelect
>;
