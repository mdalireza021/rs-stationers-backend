import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { queuedEmails } from '../../database/schema/email.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { EmailMessage } from './email-message.js';
import { QueuedEmail } from './schemas/queued-email.schema.js';

/** An email ready to save: its message, its id and when it may be sent. */
export interface QueuedEmailInput extends EmailMessage {
  queuedEmailId: number;
  nextAttemptAt: Date;
  /** True for a record whose body was left out (see `QueuedEmail.redacted`). */
  redacted?: boolean;
  /**
   * For an email sent straight away rather than by the send-emails job: the
   * attempt that holds it. It is saved with that attempt counted.
   */
  claimId?: string;
}

/** An email a send attempt holds: `claimId` names the attempt. */
export type ClaimedEmail = QueuedEmail & { claimId: string };

/** Where an email is in the outbox. */
export enum QueuedEmailStatus {
  /** Waiting to be sent, or to be tried again. */
  Queued = 'Queued',
  Sent = 'Sent',
  /** Every attempt failed; it is not tried again. */
  Failed = 'Failed',
}

/** Filters of the admin email list. */
export interface QueuedEmailQuery {
  status?: QueuedEmailStatus;
  orderId?: number;
  /** Part of the recipient or the subject. */
  q?: string;
}

/** The admin list leaves the bodies out. */
export type QueuedEmailSummary = Omit<QueuedEmail, 'html' | 'text'>;

/** A redacted email gets one attempt: once tried and not sent, it failed. */
const triedRedacted = () =>
  and(eq(queuedEmails.redacted, true), gte(queuedEmails.sentTries, 1));

/** The emails with this status, as `statusOf` in EmailAdminService. */
const statusFilter = (
  status: QueuedEmailStatus,
  maxTries: number,
): SQL | undefined => {
  switch (status) {
    case QueuedEmailStatus.Sent:
      return isNotNull(queuedEmails.sentAt);
    case QueuedEmailStatus.Queued:
      return and(
        isNull(queuedEmails.sentAt),
        lt(queuedEmails.sentTries, maxTries),
        sql`not (${triedRedacted()})`,
      );
    case QueuedEmailStatus.Failed:
      return and(
        isNull(queuedEmails.sentAt),
        or(gte(queuedEmails.sentTries, maxTries), triedRedacted()),
      );
  }
};

/** Every column but the bodies, for the admin list. */
const SUMMARY_COLUMNS = {
  queuedEmailId: queuedEmails.queuedEmailId,
  template: queuedEmails.template,
  to: queuedEmails.to,
  toName: queuedEmails.toName,
  subject: queuedEmails.subject,
  orderId: queuedEmails.orderId,
  customerId: queuedEmails.customerId,
  sentTries: queuedEmails.sentTries,
  sentAt: queuedEmails.sentAt,
  nextAttemptAt: queuedEmails.nextAttemptAt,
  lockedUntil: queuedEmails.lockedUntil,
  claimId: queuedEmails.claimId,
  lastError: queuedEmails.lastError,
  redacted: queuedEmails.redacted,
  createdAt: queuedEmails.createdAt,
  updatedAt: queuedEmails.updatedAt,
};

/** PostgreSQL access for the email outbox. */
@Injectable()
export class QueuedEmailRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Saves the emails, in the caller's transaction when given one. */
  async insertMany(
    emails: readonly QueuedEmailInput[],
    executor: Database | Transaction = this.db,
  ): Promise<void> {
    if (emails.length === 0) return;
    await executor.insert(queuedEmails).values(
      emails.map((email) => ({
        ...email,
        claimId: email.claimId ?? null,
        sentTries: email.claimId ? 1 : 0,
        sentAt: null,
      })),
    );
  }

  /**
   * Claims the email that has waited longest among those due and not yet
   * tried `maxTries` times, until `lockedUntil`, counting the attempt and
   * naming it with a new `claimId`. Null when none is due. Redacted emails
   * have no body to send and are never claimed. Concurrent callers skip
   * rows another one is claiming, so two never get the same email.
   */
  async claimNext(
    now: Date,
    lockedUntil: Date,
    maxTries: number,
  ): Promise<ClaimedEmail | null> {
    const next = this.db
      .select({ id: queuedEmails.queuedEmailId })
      .from(queuedEmails)
      .where(
        and(
          isNull(queuedEmails.sentAt),
          lt(queuedEmails.sentTries, maxTries),
          lte(queuedEmails.nextAttemptAt, now),
          eq(queuedEmails.redacted, false),
          or(
            isNull(queuedEmails.lockedUntil),
            lte(queuedEmails.lockedUntil, now),
          ),
        ),
      )
      .orderBy(asc(queuedEmails.nextAttemptAt))
      .limit(1)
      .for('update', { skipLocked: true });
    const [claimed] = await this.db
      .update(queuedEmails)
      .set({
        lockedUntil,
        claimId: randomUUID(),
        sentTries: sql`${queuedEmails.sentTries} + 1`,
      })
      .where(inArray(queuedEmails.queuedEmailId, next))
      .returning();
    return (claimed as ClaimedEmail | undefined) ?? null;
  }

  /**
   * Records that the email was sent, unless an attempt already did. A send
   * that happened is recorded even when its claim ran out meanwhile.
   */
  async markSent(queuedEmailId: number, sentAt: Date): Promise<void> {
    await this.db
      .update(queuedEmails)
      .set({ sentAt, lockedUntil: null, claimId: null, lastError: null })
      .where(
        and(
          eq(queuedEmails.queuedEmailId, queuedEmailId),
          isNull(queuedEmails.sentAt),
        ),
      );
  }

  /**
   * Records that the attempt `claimId` failed; the email is tried again from
   * `nextAttemptAt`. Only while that attempt still holds the email.
   * @returns false, changing nothing, when it no longer does: its claim ran
   *   out and another attempt took the email, or one sent it.
   */
  async markFailed(
    queuedEmailId: number,
    claimId: string,
    error: string,
    nextAttemptAt: Date,
  ): Promise<boolean> {
    const updated = await this.db
      .update(queuedEmails)
      .set({
        lockedUntil: null,
        claimId: null,
        lastError: error,
        nextAttemptAt,
      })
      .where(
        and(
          eq(queuedEmails.queuedEmailId, queuedEmailId),
          eq(queuedEmails.claimId, claimId),
          isNull(queuedEmails.sentAt),
        ),
      )
      .returning({ id: queuedEmails.queuedEmailId });
    return updated.length > 0;
  }

  /** A page of emails, newest first, without their bodies. */
  async findPage(
    query: QueuedEmailQuery,
    page: PageRequest,
    maxTries: number,
  ): Promise<Page<QueuedEmailSummary>> {
    const filters: (SQL | undefined)[] = [];
    if (query.status) filters.push(statusFilter(query.status, maxTries));
    if (query.orderId !== undefined) {
      filters.push(eq(queuedEmails.orderId, query.orderId));
    }
    if (query.q) {
      const text = containsPattern(query.q);
      filters.push(
        or(ilike(queuedEmails.to, text), ilike(queuedEmails.subject, text)),
      );
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select(SUMMARY_COLUMNS)
        .from(queuedEmails)
        .where(where)
        .orderBy(desc(queuedEmails.queuedEmailId))
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(queuedEmails).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  async findById(queuedEmailId: number): Promise<QueuedEmail | null> {
    const [email] = await this.db
      .select()
      .from(queuedEmails)
      .where(eq(queuedEmails.queuedEmailId, queuedEmailId));
    return email ?? null;
  }
}
