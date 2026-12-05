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
}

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
      emails.map((email) => ({ ...email, sentTries: 0, sentAt: null })),
      { session },
    );
  }

  /**
   * Claims the email that has waited longest among those due and not yet
   * tried `maxTries` times, until `lockedUntil`. Null when none is due.
   */
  claimNext(
    now: Date,
    lockedUntil: Date,
    maxTries: number,
  ): Promise<QueuedEmail | null> {
    return this.emails
      .findOneAndUpdate(
        {
          sentAt: null,
          sentTries: { $lt: maxTries },
          nextAttemptAt: { $lte: now },
          $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
        },
        { $set: { lockedUntil } },
        { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
      )
      .lean<QueuedEmail>()
      .exec();
  }

  /** Records that the claimed email was sent. */
  async markSent(queuedEmailId: number, sentAt: Date): Promise<void> {
    await this.emails
      .updateOne(
        { queuedEmailId },
        {
          $set: { sentAt, lockedUntil: null, lastError: null },
          $inc: { sentTries: 1 },
        },
      )
      .exec();
  }

  /** Records a failed attempt; it is tried again from `nextAttemptAt`. */
  async markFailed(
    queuedEmailId: number,
    error: string,
    nextAttemptAt: Date,
  ): Promise<void> {
    await this.emails
      .updateOne(
        { queuedEmailId },
        {
          $set: { lockedUntil: null, lastError: error, nextAttemptAt },
          $inc: { sentTries: 1 },
        },
      )
      .exec();
  }

  /** A page of emails, newest first, without their bodies. */
  async findPage(
    query: QueuedEmailQuery,
    page: PageRequest,
    maxTries: number,
  ): Promise<Page<QueuedEmailSummary>> {
    const filter: QueryFilter<QueuedEmail> = {};
    if (query.status === QueuedEmailStatus.Sent) {
      filter.sentAt = { $ne: null };
    } else if (query.status === QueuedEmailStatus.Queued) {
      filter.sentAt = null;
      filter.sentTries = { $lt: maxTries };
    } else if (query.status === QueuedEmailStatus.Failed) {
      filter.sentAt = null;
      filter.sentTries = { $gte: maxTries };
    }
    if (query.orderId !== undefined) filter.orderId = query.orderId;
    if (query.q) {
      const text = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [{ to: text }, { subject: text }];
    }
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
