import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientSession } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { AppConfig } from '../../config/configuration.js';
import { BackgroundWork } from './background-work.js';
import { EmailDispatcher } from './email-dispatcher.service.js';
import type { EmailMessage, StoreIdentity } from './email-message.js';
import {
  type QueuedEmailInput,
  QueuedEmailRepository,
} from './queued-email.repository.js';

/** The body a redacted email's record keeps instead of the real one. */
export const REDACTED_EMAIL_TEXT =
  'Not stored: this email held a secret link, such as a password recovery link.';

/**
 * Queues emails, as nopCommerce's queued emails, and sends them right after
 * the response; the send-emails job retries what fails. With email off (no
 * SMTP_HOST), nothing is queued or sent.
 *
 * To queue emails with other writes in one transaction, `prepare` them
 * before it (that takes their ids, which a retried transaction must not do
 * again), `save` them inside it, and call `sendQueuedSoon` once it commits.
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
    private readonly dispatcher: EmailDispatcher,
    private readonly background: BackgroundWork,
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

  /** Prepares and saves, outside any transaction, and sends them soon. */
  async queue(
    messages: readonly EmailMessage[],
    now: Date = new Date(),
  ): Promise<void> {
    const prepared = await this.prepare(messages, now);
    await this.save(prepared);
    if (prepared.length > 0) this.sendQueuedSoon();
  }

  /**
   * Sends the emails that are due right after the response: those just
   * saved and any still waiting. What fails or is left over, the send-emails
   * job sends later. Call it once the emails are committed.
   */
  sendQueuedSoon(): void {
    if (!this.enabled) return;
    this.background.run('Sending queued emails', () =>
      this.dispatcher.sendDue(),
    );
  }

  /**
   * Sends an email that holds a secret, such as a password recovery link,
   * once, right after the response, and never stores its body: the outbox
   * keeps a redacted record (recipient and subject, with a placeholder body)
   * that says whether it was sent. All of it happens after the response, so
   * how long the request takes does not tell whether an email went out.
   * Does nothing when email is off.
   */
  sendPrivately(message: EmailMessage, now: Date = new Date()): void {
    if (!this.enabled) return;
    this.background.run('Sending a private email', async () => {
      const [record] = await this.prepare(
        [
          {
            ...message,
            html: `<p>${REDACTED_EMAIL_TEXT}</p>`,
            text: REDACTED_EMAIL_TEXT,
          },
        ],
        now,
      );
      // Saved held by this send, with its one attempt counted.
      const claimId = randomUUID();
      await this.save([{ ...record, redacted: true, claimId }]);
      const { to, toName, subject, html, text } = message;
      await this.dispatcher.sendRedacted(record.queuedEmailId, claimId, {
        to,
        toName,
        subject,
        html,
        text,
      });
    });
  }
}
