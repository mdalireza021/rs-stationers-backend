import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { type EmailMessage, EmailTemplate } from './email-message.js';
import { EmailOutbox } from './email-outbox.service.js';
import { QueuedEmailRepository } from './queued-email.repository.js';

const now = new Date('2026-12-05T12:00:00Z');
const session = { id: 'session' };

const message = (to: string): EmailMessage => ({
  template: EmailTemplate.OrderShipped,
  to,
  toName: null,
  subject: 'Order RS-000007 has shipped',
  html: '<p>Shipped</p>',
  text: 'Shipped',
  orderId: 7,
  customerId: 5,
});

const configWith = (smtp: object | null) => ({
  get: (key: string) =>
    ({
      email: {
        smtp,
        from: smtp ? 'Rs <no-reply@rs.example>' : null,
        storeOwnerEmail: 'owner@rs.example',
      },
      'app.name': 'Rs Stationers',
      'store.websiteUrl': 'https://rs.example',
    })[key],
});

describe('EmailOutbox', () => {
  const emails = { insertMany: vi.fn() };
  const ids = { reserve: vi.fn() };

  const outboxWith = async (smtp: object | null) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailOutbox,
        { provide: QueuedEmailRepository, useValue: emails },
        { provide: IdSequenceService, useValue: ids },
        { provide: ConfigService, useValue: configWith(smtp) },
      ],
    }).compile();
    return moduleRef.get(EmailOutbox);
  };

  beforeEach(() => {
    vi.resetAllMocks();
    ids.reserve.mockResolvedValue([8, 9]);
  });

  it('knows the store and where its notifications go', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });
    expect(outbox.enabled).toBe(true);
    expect(outbox.store).toEqual({
      name: 'Rs Stationers',
      websiteUrl: 'https://rs.example',
    });
    expect(outbox.storeOwnerEmail).toBe('owner@rs.example');
  });

  it('gives the messages ids, due now, and saves them in the transaction', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });

    const prepared = await outbox.prepare(
      [message('jane@example.com'), message('john@example.com')],
      now,
    );
    expect(ids.reserve).toHaveBeenCalledWith('queuedEmailId', 2);
    expect(prepared).toEqual([
      { ...message('jane@example.com'), queuedEmailId: 8, nextAttemptAt: now },
      { ...message('john@example.com'), queuedEmailId: 9, nextAttemptAt: now },
    ]);

    await outbox.save(prepared, session as never);
    expect(emails.insertMany).toHaveBeenCalledWith(prepared, session);
  });

  it('queues nothing while email is off', async () => {
    const outbox = await outboxWith(null);

    expect(outbox.enabled).toBe(false);
    await expect(
      outbox.prepare([message('jane@example.com')], now),
    ).resolves.toEqual([]);
    await outbox.queue([message('jane@example.com')], now);
    expect(ids.reserve).not.toHaveBeenCalled();
    expect(emails.insertMany).toHaveBeenCalledWith([], undefined);
  });
});
