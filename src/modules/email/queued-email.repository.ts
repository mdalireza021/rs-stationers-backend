import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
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
const TRIED_REDACTED: QueryFilter<QueuedEmail> = {
  redacted: true,
  sentTries: { $gte: 1 },
};

/** The emails with this status, as `statusOf` in EmailAdminService. */
const statusFilter = (
  status: QueuedEmailStatus,
  maxTries: number,
): QueryFilter<QueuedEmail> => {
  switch (status) {
    case QueuedEmailStatus.Sent:
      return { sentAt: { $ne: null } };
    case QueuedEmailStatus.Queued:
      return {
        sentAt: null,
        sentTries: { $lt: maxTries },
        $nor: [TRIED_REDACTED],
      };
    case QueuedEmailStatus.Failed:
      return {
        sentAt: null,
        $or: [{ sentTries: { $gte: maxTries } }, TRIED_REDACTED],
      };
  }
};

/** MongoDB access for the email outbox. */
@Injectable()
export class QueuedEmailRepository {
  constructor(
    @InjectModel(QueuedEmail.name) private readonly emails: Model<QueuedEmail>,
  ) {}

  /** Saves the emails, in the caller's transaction when given one. */
  async insertMany(
    emails: readonly QueuedEmailInput[],
    session?: ClientSession,
  ): Promise<void> {
    if (emails.length === 0) return;
    await this.emails.insertMany(
      emails.map((email) => ({
        ...email,
        claimId: email.claimId ?? null,
        sentTries: email.claimId ? 1 : 0,
        sentAt: null,
      })),
      { session },
    );
  }

  /**
   * Claims the email that has waited longest among those due and not yet
   * tried `maxTries` times, until `lockedUntil`, counting the attempt and
   * naming it with a new `claimId`. Null when none is due. Redacted emails
   * have no body to send and are never claimed.
   */
  claimNext(
    now: Date,
    lockedUntil: Date,
    maxTries: number,
  ): Promise<ClaimedEmail | null> {
    return this.emails
      .findOneAndUpdate(
        {
          sentAt: null,
          sentTries: { $lt: maxTries },
          nextAttemptAt: { $lte: now },
          redacted: { $ne: true },
          $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
        },
        {
          $set: { lockedUntil, claimId: randomUUID() },
          $inc: { sentTries: 1 },
        },
        { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
      )
      .lean<ClaimedEmail>()
      .exec();
  }

  /**
   * Records that the email was sent, unless an attempt already did. A send
   * that happened is recorded even when its claim ran out meanwhile.
   */
  async markSent(queuedEmailId: number, sentAt: Date): Promise<void> {
    await this.emails
      .updateOne(
        { queuedEmailId, sentAt: null },
        { $set: { sentAt, lockedUntil: null, claimId: null, lastError: null } },
      )
      .exec();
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
    const result = await this.emails
      .updateOne(
        { queuedEmailId, claimId, sentAt: null },
        {
          $set: {
            lockedUntil: null,
            claimId: null,
            lastError: error,
            nextAttemptAt,
          },
        },
      )
      .exec();
    return result.matchedCount > 0;
  }

  /** A page of emails, newest first, without their bodies. */
  async findPage(
    query: QueuedEmailQuery,
    page: PageRequest,
    maxTries: number,
  ): Promise<Page<QueuedEmailSummary>> {
    const parts: QueryFilter<QueuedEmail>[] = [];
    if (query.status) parts.push(statusFilter(query.status, maxTries));
    if (query.orderId !== undefined) parts.push({ orderId: query.orderId });
    if (query.q) {
      const text = new RegExp(escapeRegex(query.q), 'i');
      parts.push({ $or: [{ to: text }, { subject: text }] });
    }
    const filter: QueryFilter<QueuedEmail> =
      parts.length > 1 ? { $and: parts } : (parts[0] ?? {});
    const [items, totalCount] = await Promise.all([
      this.emails
        .find(filter, { html: 0, text: 0 })
        .sort({ queuedEmailId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<QueuedEmailSummary[]>()
        .exec(),
      this.emails.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  findById(queuedEmailId: number): Promise<QueuedEmail | null> {
    return this.emails.findOne({ queuedEmailId }).lean<QueuedEmail>().exec();
  }
}
