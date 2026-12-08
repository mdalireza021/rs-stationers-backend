import { Injectable, Logger } from '@nestjs/common';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { EmailSender, type OutgoingEmail } from './email-sender.js';
import { QueuedEmailRepository } from './queued-email.repository.js';

/** Attempts per email before it counts as failed, as nopCommerce. */
export const MAX_SEND_TRIES = 3;
/** How long a run holds an email it is sending. */
export const SEND_LOCK_MS = 2 * 60_000;
/** The wait before the second attempt; it doubles after each failure. */
export const RETRY_DELAY_MS = 5 * 60_000;
/** Emails one run sends at most. */
export const MAX_EMAILS_PER_RUN = 25;
/** A run stops claiming emails after this, to finish within a function's time. */
export const RUN_TIME_BUDGET_MS = 20_000;

const MAX_ERROR_LENGTH = 500;

/** What a send-emails run did. */
export interface SendEmailsResult {
  sent: number;
  failed: number;
  /** True when it stopped at its limit or time budget: more may be due. */
  more: boolean;
}

/**
 * Sends the emails that are due, oldest first, one at a time: each is
 * claimed, so overlapping runs never send the same email. A failure is
 * retried later, at most `MAX_SEND_TRIES` attempts in all, counting attempts
 * a crash cut short. A run whose claim ran out records a send, but not a
 * failure: by then another run holds the email. Runs right after
 * a request queues emails (`EmailOutbox.sendQueuedSoon`) and from the
 * send-emails job, which picks up what those runs left.
 */
@Injectable()
export class EmailDispatcher {
  private readonly logger = new Logger(EmailDispatcher.name);

  constructor(
    private readonly emails: QueuedEmailRepository,
    private readonly sender: EmailSender,
  ) {}

  async sendDue(
    clock: () => Date = () => new Date(),
  ): Promise<SendEmailsResult> {
    const started = clock().getTime();
    const result: SendEmailsResult = { sent: 0, failed: 0, more: false };

    while (result.sent + result.failed < MAX_EMAILS_PER_RUN) {
      const now = clock();
      if (now.getTime() - started >= RUN_TIME_BUDGET_MS) {
        result.more = true;
        return result;
      }
      const email = await this.emails.claimNext(
        now,
        new Date(now.getTime() + SEND_LOCK_MS),
        MAX_SEND_TRIES,
      );
      if (!email) return result;

      try {
        await this.sender.send(email);
        await this.emails.markSent(email.queuedEmailId, clock());
        result.sent++;
      } catch (error) {
        const reason = failureReason(error);
        const failedAt = clock();
        // `sentTries` already counts this attempt.
        const recorded = await this.emails.markFailed(
          email.queuedEmailId,
          email.claimId,
          reason,
          new Date(
            failedAt.getTime() + RETRY_DELAY_MS * 2 ** (email.sentTries - 1),
          ),
        );
        result.failed++;
        const last = email.sentTries >= MAX_SEND_TRIES;
        this.logger.warn(
          `Email ${email.queuedEmailId} (${email.template}) failed${last ? ' for the last time' : ''}${recorded ? '' : ' after its claim ran out, so another run holds it'}: ${reason}`,
        );
      }
    }
    result.more = true;
    return result;
  }

  /**
   * Sends an email whose outbox record is redacted (its body was never
   * stored), once, and records how it went. The record was saved holding
   * this attempt (`claimId`). A failure is final: there is no body to try
   * again with, so the customer asks again.
   * @returns whether it was sent.
   */
  async sendRedacted(
    queuedEmailId: number,
    claimId: string,
    email: OutgoingEmail,
    clock: () => Date = () => new Date(),
  ): Promise<boolean> {
    try {
      await this.sender.send(email);
    } catch (error) {
      const reason = failureReason(error);
      await this.emails.markFailed(queuedEmailId, claimId, reason, clock());
      this.logger.warn(`Email ${queuedEmailId} failed: ${reason}`);
      return false;
    }
    await this.emails.markSent(queuedEmailId, clock());
    return true;
  }
}

/** Why sending failed, without credentials, short enough to store. */
const failureReason = (error: unknown): string =>
  redactCredentials(
    error instanceof Error ? error.message : String(error),
  ).slice(0, MAX_ERROR_LENGTH);
