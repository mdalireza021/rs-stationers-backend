import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import type {
  AdminEmailDto,
  AdminEmailListQueryDto,
  AdminEmailPageDto,
  AdminEmailSummaryDto,
} from './dto/admin-email.dto.js';
import { MAX_SEND_TRIES } from './email-dispatcher.service.js';
import { EmailOutbox } from './email-outbox.service.js';
import {
  QueuedEmailRepository,
  QueuedEmailStatus,
  type QueuedEmailSummary,
} from './queued-email.repository.js';

/**
 * Where an email is in the outbox. A redacted email gets a single attempt,
 * so once tried and not sent it failed.
 */
export const statusOf = (
  email: Pick<QueuedEmailSummary, 'sentAt' | 'sentTries' | 'redacted'>,
): QueuedEmailStatus => {
  if (email.sentAt) return QueuedEmailStatus.Sent;
  const maxTries = email.redacted ? 1 : MAX_SEND_TRIES;
  return email.sentTries >= maxTries
    ? QueuedEmailStatus.Failed
    : QueuedEmailStatus.Queued;
};

const toSummaryDto = (email: QueuedEmailSummary): AdminEmailSummaryDto => ({
  queuedEmailId: email.queuedEmailId,
  template: email.template,
  status: statusOf(email),
  to: email.to,
  toName: email.toName,
  subject: email.subject,
  orderId: email.orderId,
  customerId: email.customerId,
  sentTries: email.sentTries,
  sentAt: email.sentAt,
  nextAttemptAt: email.nextAttemptAt,
  lastError: email.lastError,
  redacted: email.redacted ?? false,
  createdAt: email.createdAt ?? null,
});

export const EMAIL_OFF_MESSAGE = 'Email is not configured';
export const REDACTED_EMAIL_MESSAGE = 'This email cannot be sent again';

const notFound = (queuedEmailId: number): NotFoundException =>
  new NotFoundException({
    message: 'Email not found',
    errors: [`There is no email with id ${queuedEmailId}`],
  });

/** The email outbox, for administrators, as nopCommerce's message queue. */
@Injectable()
export class EmailAdminService {
  constructor(
    private readonly emails: QueuedEmailRepository,
    private readonly outbox: EmailOutbox,
  ) {}

  async list(query: AdminEmailListQueryDto): Promise<AdminEmailPageDto> {
    const page = await this.emails.findPage(
      { status: query.status, orderId: query.orderId, q: query.q || undefined },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
      MAX_SEND_TRIES,
    );
    return {
      items: page.items.map(toSummaryDto),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such email. */
  async get(queuedEmailId: number): Promise<AdminEmailDto> {
    const email = await this.emails.findById(queuedEmailId);
    if (!email) throw notFound(queuedEmailId);
    return { ...toSummaryDto(email), html: email.html, text: email.text };
  }

  /**
   * Queues a copy of the email and sends it right after the response, as
   * nopCommerce's "Requeue": for one that failed, or one the customer did
   * not get. The original stays as it is.
   * @throws NotFoundException when there is no such email.
   * @throws ConflictException when the email is redacted: its body, a
   *   password recovery link, was never stored.
   * @throws ServiceUnavailableException when email is off (no SMTP_HOST).
   */
  async requeue(
    queuedEmailId: number,
    now: Date = new Date(),
  ): Promise<AdminEmailDto> {
    const email = await this.emails.findById(queuedEmailId);
    if (!email) throw notFound(queuedEmailId);
    if (email.redacted) {
      throw new ConflictException({
        message: REDACTED_EMAIL_MESSAGE,
        errors: [
          'Its body held a password recovery link and was never stored: the customer can ask for a new link',
        ],
      });
    }
    if (!this.outbox.enabled) {
      throw new ServiceUnavailableException({
        message: EMAIL_OFF_MESSAGE,
        errors: ['Set SMTP_HOST and EMAIL_FROM to send emails'],
      });
    }
    const [copy] = await this.outbox.prepare(
      [
        {
          template: email.template,
          to: email.to,
          toName: email.toName,
          subject: email.subject,
          html: email.html,
          text: email.text,
          orderId: email.orderId,
          customerId: email.customerId,
        },
      ],
      now,
    );
    await this.outbox.save([copy]);
    this.outbox.sendQueuedSoon();
    return this.get(copy.queuedEmailId);
  }
}
