import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientSession } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { AppConfig } from '../../config/configuration.js';
import type { EmailMessage, StoreIdentity } from './email-message.js';
import {
  type QueuedEmailInput,
  QueuedEmailRepository,
} from './queued-email.repository.js';

/**
 * Queues emails for the send-emails job, as nopCommerce's queued emails.
 * With email off (no SMTP_HOST), nothing is queued.
 *
 * To queue emails with other writes in one transaction, `prepare` them
 * before it (that takes their ids, which a retried transaction must not do
 * again) and `save` them inside it.
 */
@Injectable()
export class EmailOutbox {
  /** Whether email is on: SMTP is configured. */
  readonly enabled: boolean;
  /** Who the store is, as emails show it. */
  readonly store: StoreIdentity;
  /** Where new-order notifications for the store go; null for none. */
  readonly storeOwnerEmail: string | null;

  constructor(
    private readonly emails: QueuedEmailRepository,
    private readonly ids: IdSequenceService,
    config: ConfigService<AppConfig, true>,
  ) {
    const email = config.get('email', { infer: true });
    this.enabled = email.smtp !== null;
    this.storeOwnerEmail = email.storeOwnerEmail;
    this.store = {
      name: config.get('app.name', { infer: true }),
      websiteUrl: config.get('store.websiteUrl', { infer: true }),
    };
  }

  /** Gives the messages their ids. Empty when email is off. */
  async prepare(
    messages: readonly EmailMessage[],
    now: Date = new Date(),
  ): Promise<QueuedEmailInput[]> {
    if (!this.enabled || messages.length === 0) return [];
    const ids = await this.ids.reserve(
      ID_SEQUENCES.QUEUED_EMAIL,
      messages.length,
    );
    return messages.map((message, i) => ({
      ...message,
      queuedEmailId: ids[i],
      nextAttemptAt: now,
    }));
  }

  /** Saves prepared emails, in the caller's transaction when given one. */
  save(
    prepared: readonly QueuedEmailInput[],
    session?: ClientSession,
  ): Promise<void> {
    return this.emails.insertMany(prepared, session);
  }

  /** Prepares and saves, outside any transaction. */
  async queue(
    messages: readonly EmailMessage[],
    now: Date = new Date(),
  ): Promise<void> {
    await this.save(await this.prepare(messages, now));
  }
}
