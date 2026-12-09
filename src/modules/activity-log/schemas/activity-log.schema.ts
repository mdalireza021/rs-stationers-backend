import type { activityLog } from '../../../database/schema/system.js';

/** How long entries are kept before the purge job deletes them. */
export const ACTIVITY_LOG_RETENTION_SECONDS = 365 * 24 * 60 * 60;

type Row = typeof activityLog.$inferSelect;

/** One admin action (a row of `activity_log`). */
export type ActivityLog = Omit<Row, 'query'> & {
  query?: Record<string, string> | null;
};
