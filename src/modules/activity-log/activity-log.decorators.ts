import { SetMetadata } from '@nestjs/common';

export const AUDIT_READ_KEY = 'activity-log:audit-read';
export const SKIP_ACTIVITY_LOG_KEY = 'activity-log:skip';

/**
 * Logs a successful GET of an admin route, with its query, as changes are:
 * for reads that take data away, such as exports.
 */
export const AuditRead = () => SetMetadata(AUDIT_READ_KEY, true);

/** Leaves an admin POST that changes nothing, such as a preview, out of the log. */
export const SkipActivityLog = () => SetMetadata(SKIP_ACTIVITY_LOG_KEY, true);
