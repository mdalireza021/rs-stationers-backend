import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EmailAdminService, statusOf } from './email-admin.service.js';
import { EmailTemplate } from './email-message.js';
import { EmailOutbox } from './email-outbox.service.js';
import {
  QueuedEmailRepository,
  QueuedEmailStatus,
} from './queued-email.repository.js';
import type { QueuedEmail } from './schemas/queued-email.schema.js';

const now = new Date('2026-12-05T12:00:00Z');

const failed = (change: Partial<QueuedEmail> = {}): QueuedEmail => ({
  queuedEmailId: 12,
  template: EmailTemplate.OrderShipped,
  to: 'jane@example.com',
  toName: 'Jane Doe',
  subject: 'Order RS-000007 has shipped',
  html: '<p>Shipped</p>',
  text: 'Shipped',
  orderId: 7,
  customerId: 5,
  sentTries: 3,
  sentAt: null,
  nextAttemptAt: now,
  lockedUntil: null,
  lastError: 'Connection refused',
  createdAt: now,
  ...change,
});

describe('statusOf', () => {
  it('is Sent once sent, Failed after the last attempt, else Queued', () => {
    expect(statusOf({ sentAt: now, sentTries: 1 })).toBe(
      QueuedEmailStatus.Sent,
    );
    expect(statusOf({ sentAt: null, sentTries: 3 })).toBe(
      QueuedEmailStatus.Failed,
    );
    expect(statusOf({ sentAt: null, sentTries: 2 })).toBe(
      QueuedEmailStatus.Queued,
    );
  });

  it('fails a redacted email after its single attempt', () => {
    expect(statusOf({ sentAt: null, sentTries: 0, redacted: true })).toBe(
      QueuedEmailStatus.Queued,
    );
    expect(statusOf({ sentAt: null, sentTries: 1, redacted: true })).toBe(
      QueuedEmailStatus.Failed,
    );
    expect(statusOf({ sentAt: now, sentTries: 1, redacted: true })).toBe(
      QueuedEmailStatus.Sent,
    );
  });
});

describe('EmailAdminService', () => {
  let service: EmailAdminService;
  const emails = { findPage: vi.fn(), findById: vi.fn() };
  const outbox = {
    enabled: true,
    prepare: vi.fn(),
    save: vi.fn(),
    sendQueuedSoon: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    outbox.enabled = true;
    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailAdminService,
        { provide: QueuedEmailRepository, useValue: emails },
        { provide: EmailOutbox, useValue: outbox },
      ],
    }).compile();
    service = moduleRef.get(EmailAdminService);
  });

  it('lists a page of emails with their status', async () => {
    const { html, text, ...summary } = failed();
    expect([html, text]).toHaveLength(2);
    emails.findPage.mockResolvedValue({ items: [summary], totalCount: 21 });

    const page = await service.list({
      pageNumber: 2,
      pageSize: 20,
      status: QueuedEmailStatus.Failed,
      q: '',
    });
    expect(emails.findPage).toHaveBeenCalledWith(
      { status: QueuedEmailStatus.Failed, orderId: undefined, q: undefined },
      { pageNumber: 2, pageSize: 20 },
      3,
    );
    expect(page).toEqual({
      items: [
        {
          queuedEmailId: 12,
          template: EmailTemplate.OrderShipped,
          status: QueuedEmailStatus.Failed,
          to: 'jane@example.com',
          toName: 'Jane Doe',
          subject: 'Order RS-000007 has shipped',
          orderId: 7,
          customerId: 5,
          sentTries: 3,
          sentAt: null,
          nextAttemptAt: now,
          lastError: 'Connection refused',
          redacted: false,
          createdAt: now,
        },
      ],
      pageNumber: 2,
      pageSize: 20,
      totalCount: 21,
      totalPages: 2,
    });
  });

  it('gets an email with its bodies, or 404', async () => {
    emails.findById.mockResolvedValueOnce(failed());
    await expect(service.get(12)).resolves.toMatchObject({
      queuedEmailId: 12,
      html: '<p>Shipped</p>',
      text: 'Shipped',
    });

    emails.findById.mockResolvedValueOnce(null);
    await expect(service.get(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('queues a copy and sends it soon, leaving the original as it is', async () => {
    emails.findById
      .mockResolvedValueOnce(failed())
      .mockResolvedValueOnce(
        failed({ queuedEmailId: 13, sentTries: 0, lastError: null }),
      );
    outbox.prepare.mockImplementation((messages: object[]) =>
      Promise.resolve(
        messages.map((m) => ({ ...m, queuedEmailId: 13, nextAttemptAt: now })),
      ),
    );

    await expect(service.requeue(12, now)).resolves.toMatchObject({
      queuedEmailId: 13,
      status: QueuedEmailStatus.Queued,
    });
    expect(outbox.prepare).toHaveBeenCalledWith(
      [
        {
          template: EmailTemplate.OrderShipped,
          to: 'jane@example.com',
          toName: 'Jane Doe',
          subject: 'Order RS-000007 has shipped',
          html: '<p>Shipped</p>',
          text: 'Shipped',
          orderId: 7,
          customerId: 5,
        },
      ],
      now,
    );
    expect(outbox.save).toHaveBeenCalledWith([
      expect.objectContaining({ queuedEmailId: 13 }),
    ]);
    expect(outbox.sendQueuedSoon).toHaveBeenCalledTimes(1);
  });

  it('never sends a redacted email again: its body was not stored', async () => {
    emails.findById.mockResolvedValue(
      failed({ template: EmailTemplate.PasswordRecovery, redacted: true }),
    );

    await expect(service.requeue(12, now)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(outbox.prepare).not.toHaveBeenCalled();
    expect(outbox.save).not.toHaveBeenCalled();
  });

  it('cannot send again while email is off, or a missing email', async () => {
    emails.findById.mockResolvedValue(failed());
    outbox.enabled = false;
    await expect(service.requeue(12, now)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    emails.findById.mockResolvedValue(null);
    await expect(service.requeue(99, now)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(outbox.save).not.toHaveBeenCalled();
  });
});
