import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { AppConfig } from '../../config/configuration.js';
import { EmailNotConfiguredError, SmtpEmailSender } from './email-sender.js';

vi.mock('nodemailer', () => ({ createTransport: vi.fn() }));

const sendMail = vi.fn();
const email = {
  to: 'jane@example.com',
  toName: 'Jane Doe',
  subject: 'Order RS-000007 received',
  html: '<p>Thanks</p>',
  text: 'Thanks',
};

const senderWith = (
  smtp: AppConfig['email']['smtp'],
  from: string | null = 'Rs Stationers <no-reply@rs.example>',
) =>
  new SmtpEmailSender({
    get: () => ({ smtp, from, storeOwnerEmail: null }),
  } as unknown as ConfigService<AppConfig, true>);

describe('SmtpEmailSender', () => {
  beforeEach(() => {
    vi.mocked(createTransport)
      .mockReset()
      .mockReturnValue({
        sendMail,
      } as unknown as ReturnType<typeof createTransport>);
    sendMail.mockReset().mockResolvedValue({});
  });

  it('sends over SMTP, creating the connection settings once', async () => {
    const sender = senderWith({
      host: 'smtp.rs.example',
      port: 587,
      secure: false,
      user: 'mailer',
      password: 'secret',
    });

    await sender.send(email);
    await sender.send({ ...email, toName: null });

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.rs.example',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'mailer', pass: 'secret' },
      }),
    );
    expect(sendMail.mock.calls).toEqual([
      [
        {
          from: 'Rs Stationers <no-reply@rs.example>',
          to: { name: 'Jane Doe', address: 'jane@example.com' },
          subject: 'Order RS-000007 received',
          html: '<p>Thanks</p>',
          text: 'Thanks',
        },
      ],
      [expect.objectContaining({ to: 'jane@example.com' })],
    ]);
  });

  it('lets a local test server without credentials skip TLS', async () => {
    await senderWith({
      host: 'localhost',
      port: 1025,
      secure: false,
      user: null,
      password: null,
    }).send(email);

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ requireTLS: false, auth: undefined }),
    );
  });

  it('refuses to send while SMTP is not configured', async () => {
    await expect(senderWith(null, null).send(email)).rejects.toBeInstanceOf(
      EmailNotConfiguredError,
    );
    expect(createTransport).not.toHaveBeenCalled();
  });
});
