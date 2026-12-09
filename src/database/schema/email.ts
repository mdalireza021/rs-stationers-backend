import { boolean, index, integer, pgTable, text } from 'drizzle-orm/pg-core';
import type { EmailTemplate } from '../../modules/email/email-message.js';
import { timestamps, tstz } from './common.js';

export const messageTemplates = pgTable('message_templates', {
  name: text('name').$type<EmailTemplate>().primaryKey(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

/** Outbox and job-claim queue. Sent rows are purged after 30 days. */
export const queuedEmails = pgTable(
  'queued_emails',
  {
    queuedEmailId: integer('queued_email_id').primaryKey(),
    template: text('template').$type<EmailTemplate>().notNull(),
    to: text('to').notNull(),
    toName: text('to_name'),
    subject: text('subject').notNull(),
    html: text('html').notNull(),
    text: text('text').notNull(),
    orderId: integer('order_id'),
    customerId: integer('customer_id'),
    sentTries: integer('sent_tries').notNull().default(0),
    sentAt: tstz('sent_at'),
    nextAttemptAt: tstz('next_attempt_at').notNull(),
    lockedUntil: tstz('locked_until'),
    claimId: text('claim_id'),
    lastError: text('last_error'),
    redacted: boolean('redacted').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('queued_emails_due_idx').on(t.sentAt, t.nextAttemptAt),
    index('queued_emails_created_idx').on(t.createdAt.desc().nullsFirst()),
    index('queued_emails_order_idx').on(t.orderId),
  ],
);
