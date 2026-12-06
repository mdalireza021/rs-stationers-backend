import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TestBackgroundWork } from '../../../test/fixtures/background-work.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { BackgroundWork } from './background-work.js';
import { EmailDispatcher } from './email-dispatcher.service.js';
import { type EmailMessage, EmailTemplate } from './email-message.js';
import { EmailOutbox, REDACTED_EMAIL_TEXT } from './email-outbox.service.js';
import { MessageTemplateService } from './message-template.service.js';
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
  const dispatcher = { sendDue: vi.fn(), sendRedacted: vi.fn() };
  const templates = { compose: vi.fn() };
  let background: TestBackgroundWork;

  const outboxWith = async (smtp: object | null) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailOutbox,
        { provide: QueuedEmailRepository, useValue: emails },
        { provide: IdSequenceService, useValue: ids },
        { provide: EmailDispatcher, useValue: dispatcher },
        { provide: BackgroundWork, useValue: background },
        { provide: MessageTemplateService, useValue: templates },
        { provide: ConfigService, useValue: configWith(smtp) },
      ],
    }).compile();
    return moduleRef.get(EmailOutbox);
  };

  beforeEach(() => {
    vi.resetAllMocks();
    background = new TestBackgroundWork();
    ids.reserve.mockResolvedValue([8, 9]);
    templates.compose.mockImplementation((messages: EmailMessage[]) =>
      Promise.resolve(messages),
    );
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
    // Sent once the transaction commits, not before.
    expect(background.names).toEqual([]);
  });

  it('sends the due emails right after the response', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });

    outbox.sendQueuedSoon();
    expect(dispatcher.sendDue).not.toHaveBeenCalled();
    expect(background.names).toEqual(['Sending queued emails']);

    await background.runAll();
    expect(dispatcher.sendDue).toHaveBeenCalledTimes(1);
  });

  it('queues emails outside a transaction and sends them soon', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });

    await outbox.queue([message('jane@example.com')], now);

    expect(emails.insertMany).toHaveBeenCalledWith(
      [
        {
          ...message('jane@example.com'),
          queuedEmailId: 8,
          nextAttemptAt: now,
        },
      ],
      undefined,
    );
    expect(background.names).toEqual(['Sending queued emails']);
  });

  it('sends a private email once and keeps only a redacted record', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });
    const secret = {
      ...message('jane@example.com'),
      template: EmailTemplate.PasswordRecovery,
      subject: 'Reset your password',
      html: '<a href="https://rs.example/reset?token=Zq9fX2">Reset</a>',
      text: 'https://rs.example/reset?token=Zq9fX2',
      orderId: null,
    };

    outbox.sendPrivately(secret, now);
    // Nothing happens before the response, so its timing tells nothing.
    expect(ids.reserve).not.toHaveBeenCalled();
    expect(emails.insertMany).not.toHaveBeenCalled();

    await background.runAll();
    expect(emails.insertMany).toHaveBeenCalledWith(
      [
        {
          ...secret,
          html: `<p>${REDACTED_EMAIL_TEXT}</p>`,
          text: REDACTED_EMAIL_TEXT,
          queuedEmailId: 8,
          nextAttemptAt: now,
          redacted: true,
          claimId: expect.any(String) as string,
        },
      ],
      undefined,
    );
    expect(JSON.stringify(emails.insertMany.mock.calls)).not.toContain(
      'Zq9fX2',
    );
    // The send holds the record it was saved with.
    const [[[saved]]] = emails.insertMany.mock.calls as [
      [{ claimId: string }],
    ][];
    expect(dispatcher.sendRedacted).toHaveBeenCalledWith(8, saved.claimId, {
      to: 'jane@example.com',
      toName: null,
      subject: 'Reset your password',
      html: secret.html,
      text: secret.text,
    });
  });

  it('words the emails by their templates before giving them ids', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });
    templates.compose.mockResolvedValue([
      { ...message('jane@example.com'), subject: 'From a template' },
    ]);

    const [prepared] = await outbox.prepare(
      [{ ...message('jane@example.com'), tokens: { 'Order.X': 'y' } }],
      now,
    );

    expect(templates.compose).toHaveBeenCalledWith(
      [expect.objectContaining({ tokens: { 'Order.X': 'y' } })],
      outbox.store,
    );
    expect(prepared.subject).toBe('From a template');
    expect(prepared).not.toHaveProperty('tokens');
  });

  it('sends a private email as its template words it, keeping only the redacted body', async () => {
    const outbox = await outboxWith({ host: 'smtp.rs.example' });
    templates.compose
      .mockResolvedValueOnce([
        {
          ...message('jane@example.com'),
          subject: 'Templated subject',
          html: '<a href="https://rs.example/reset?token=Zq9fX2">Go</a>',
          text: 'https://rs.example/reset?token=Zq9fX2',
        },
      ])
      .mockImplementation((messages: EmailMessage[]) =>
        Promise.resolve(messages),
      );

    outbox.sendPrivately(
      { ...message('jane@example.com'), tokens: { 'Customer.X': 'y' } },
      now,
    );
    await background.runAll();

    expect(JSON.stringify(emails.insertMany.mock.calls)).not.toContain(
      'Zq9fX2',
    );
    expect(emails.insertMany).toHaveBeenCalledWith(
      [expect.objectContaining({ subject: 'Templated subject' })],
      undefined,
    );
    expect(dispatcher.sendRedacted).toHaveBeenCalledWith(
      8,
      expect.any(String),
      expect.objectContaining({
        subject: 'Templated subject',
        text: 'https://rs.example/reset?token=Zq9fX2',
      }),
    );
  });

  it('queues and sends nothing while email is off', async () => {
    const outbox = await outboxWith(null);

    expect(outbox.enabled).toBe(false);
    await expect(
      outbox.prepare([message('jane@example.com')], now),
    ).resolves.toEqual([]);
    await outbox.queue([message('jane@example.com')], now);
    outbox.sendQueuedSoon();
    outbox.sendPrivately(message('jane@example.com'), now);
    expect(ids.reserve).not.toHaveBeenCalled();
    expect(emails.insertMany).toHaveBeenCalledWith([], undefined);
    expect(background.names).toEqual([]);
  });
});
