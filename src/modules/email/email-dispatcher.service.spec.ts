import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EmailDispatcher,
  MAX_EMAILS_PER_RUN,
  MAX_SEND_TRIES,
  RETRY_DELAY_MS,
  RUN_TIME_BUDGET_MS,
  SEND_LOCK_MS,
} from './email-dispatcher.service.js';
import { EmailTemplate } from './email-message.js';
import { EmailSender } from './email-sender.js';
import {
  type ClaimedEmail,
  QueuedEmailRepository,
} from './queued-email.repository.js';

const now = new Date('2026-12-05T12:00:00Z');
const clock = () => now;

/** An email as `claimNext` returns it: its attempt counted and named. */
const queued = (change: Partial<ClaimedEmail> = {}): ClaimedEmail => ({
  queuedEmailId: 12,
  template: EmailTemplate.OrderShipped,
  to: 'jane@example.com',
  toName: 'Jane Doe',
  subject: 'Order RS-000007 has shipped',
  html: '<p>Shipped</p>',
  text: 'Shipped',
  orderId: 7,
  customerId: 5,
  sentTries: 1,
  claimId: 'claim-12',
  sentAt: null,
  nextAttemptAt: now,
  lockedUntil: null,
  lastError: null,
  ...change,
});

describe('EmailDispatcher', () => {
  let dispatcher: EmailDispatcher;
  const emails = { claimNext: vi.fn(), markSent: vi.fn(), markFailed: vi.fn() };
  const sender = { send: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailDispatcher,
        { provide: QueuedEmailRepository, useValue: emails },
        { provide: EmailSender, useValue: sender },
      ],
    }).compile();
    dispatcher = moduleRef.get(EmailDispatcher);
  });

  it('claims each due email, sends it and records it as sent', async () => {
    emails.claimNext
      .mockResolvedValueOnce(queued())
      .mockResolvedValueOnce(queued({ queuedEmailId: 13 }))
      .mockResolvedValueOnce(null);

    await expect(dispatcher.sendDue(clock)).resolves.toEqual({
      sent: 2,
      failed: 0,
      more: false,
    });
    expect(emails.claimNext).toHaveBeenCalledWith(
      now,
      new Date(now.getTime() + SEND_LOCK_MS),
      MAX_SEND_TRIES,
    );
    expect(sender.send).toHaveBeenCalledWith(queued());
    expect(emails.markSent.mock.calls).toEqual([
      [12, now],
      [13, now],
    ]);
  });

  it('records a failure and tries again later, waiting longer each time', async () => {
    sender.send.mockRejectedValue(
      new Error('connect ECONNREFUSED smtp://user:secret@smtp.rs.example'),
    );
    emails.markFailed.mockResolvedValue(true);
    emails.claimNext
      .mockResolvedValueOnce(queued())
      .mockResolvedValueOnce(
        queued({ queuedEmailId: 13, sentTries: 2, claimId: 'claim-13' }),
      )
      .mockResolvedValueOnce(null);

    await expect(dispatcher.sendDue(clock)).resolves.toEqual({
      sent: 0,
      failed: 2,
      more: false,
    });
    expect(emails.markFailed.mock.calls).toEqual([
      [
        12,
        'claim-12',
        expect.not.stringContaining('secret'),
        new Date(now.getTime() + RETRY_DELAY_MS),
      ],
      [
        13,
        'claim-13',
        expect.stringContaining('ECONNREFUSED'),
        new Date(now.getTime() + 2 * RETRY_DELAY_MS),
      ],
    ]);
    expect(emails.markSent).not.toHaveBeenCalled();
  });

  it('says so when a failure comes after its claim ran out', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    sender.send.mockRejectedValue(new Error('timed out'));
    emails.markFailed.mockResolvedValue(false);
    emails.claimNext
      .mockResolvedValueOnce(queued({ sentTries: MAX_SEND_TRIES }))
      .mockResolvedValueOnce(null);

    await expect(dispatcher.sendDue(clock)).resolves.toMatchObject({
      failed: 1,
    });
    expect(warn).toHaveBeenCalledWith(
      'Email 12 (ShipmentSent.CustomerNotification) failed for the last time after its claim ran out, so another run holds it: timed out',
    );
  });

  it('stops at its limit, saying more may be due', async () => {
    emails.claimNext.mockResolvedValue(queued());

    await expect(dispatcher.sendDue(clock)).resolves.toEqual({
      sent: MAX_EMAILS_PER_RUN,
      failed: 0,
      more: true,
    });
  });

  it('stops claiming once its time is up', async () => {
    emails.claimNext.mockResolvedValue(queued());
    let ms = now.getTime();
    // Each send takes 8 seconds.
    sender.send.mockImplementation(() => {
      ms += 8000;
      return Promise.resolve();
    });

    await expect(dispatcher.sendDue(() => new Date(ms))).resolves.toEqual({
      sent: Math.ceil(RUN_TIME_BUDGET_MS / 8000),
      failed: 0,
      more: true,
    });
  });

  describe('a redacted email', () => {
    const email = {
      to: 'jane@example.com',
      toName: 'Jane Doe',
      subject: 'Reset your password',
      html: '<a href="https://rs.example/reset?token=secret">Reset</a>',
      text: 'https://rs.example/reset?token=secret',
    };

    it('is sent with the body it was given and recorded as sent', async () => {
      await expect(
        dispatcher.sendRedacted(14, 'claim-14', email, clock),
      ).resolves.toBe(true);
      expect(sender.send).toHaveBeenCalledWith(email);
      expect(emails.markSent).toHaveBeenCalledWith(14, now);
      expect(emails.claimNext).not.toHaveBeenCalled();
    });

    it('fails for good on the first error: there is no body to retry', async () => {
      sender.send.mockRejectedValue(
        new Error('connect ECONNREFUSED smtp://user:secret@smtp.rs.example'),
      );

      await expect(
        dispatcher.sendRedacted(14, 'claim-14', email, clock),
      ).resolves.toBe(false);
      expect(emails.markFailed).toHaveBeenCalledWith(
        14,
        'claim-14',
        expect.not.stringContaining('secret'),
        now,
      );
      expect(emails.markSent).not.toHaveBeenCalled();
    });
  });
});
