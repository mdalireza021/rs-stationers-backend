import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { queuedEmails } from '../../../database/schema/email.js';

/** How long sent emails are kept before the purge job deletes them. */
export const SENT_EMAIL_RETENTION_SECONDS = 30 * 24 * 60 * 60;

type Row = WithOptionalTimestamps<typeof queuedEmails.$inferSelect>;

/**
 * An email in the outbox (a row of `queued_emails`). `redacted` marks a
 * record whose body was left out because it held a secret (a recovery link).
 */
export type QueuedEmail = Omit<Row, 'redacted' | 'claimId'> & {
  redacted?: boolean;
  claimId?: string | null;
};
