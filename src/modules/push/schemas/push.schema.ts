import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type {
  pushEventTemplates,
  pushNotifications,
  pushTemplates,
} from '../../../database/schema/system.js';

/** A saved campaign message (a row of `push_templates`). */
export type PushTemplate = WithOptionalTimestamps<
  typeof pushTemplates.$inferSelect
>;

/** An administrator's wording of an order push (`push_event_templates`). */
export type PushEventTemplate = WithOptionalTimestamps<
  typeof pushEventTemplates.$inferSelect
>;

/** One push send and how it went (`push_notifications`). */
export type PushNotification = WithOptionalTimestamps<
  typeof pushNotifications.$inferSelect
>;

/** How far a send got. */
export enum PushStatus {
  /** A campaign with devices left to send to. */
  Sending = 'sending',
  Sent = 'sent',
  /** Some devices failed. */
  Partial = 'partial',
  Failed = 'failed',
  /** Nothing to send to. */
  Skipped = 'skipped',
}

export const PUSH_STATUSES: readonly PushStatus[] = Object.values(PushStatus);

export enum PushKind {
  Campaign = 'campaign',
  Order = 'order',
}

export enum PushTarget {
  All = 'all',
  Subscription = 'subscription',
  Customer = 'customer',
  Order = 'order',
}

/** Push history older than this is deleted by the daily purge. */
export const PUSH_HISTORY_RETENTION_SECONDS = 90 * 24 * 60 * 60;
