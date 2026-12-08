import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { AppConfig, SmtpConfig } from '../../config/configuration.js';
import type { EmailContent } from './email-message.js';

/** An email on its way out. */
export interface OutgoingEmail extends EmailContent {
  to: string;
  toName: string | null;
}

/**
 * Sends one email or throws why it could not. The outbox calls it from the
 * send-emails job, never from a customer's request. Another provider (an
 * HTTP API such as Resend) can implement it later.
 */
export abstract class EmailSender {
  abstract send(email: OutgoingEmail): Promise<void>;
}

/** Sending was attempted while SMTP is not configured. */
export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email is not configured: set SMTP_HOST and EMAIL_FROM');
  }
}

const createSmtpTransport = (smtp: SmtpConfig) =>
  createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // With credentials, STARTTLS is required on a non-TLS port, so they never
    // travel in clear text. A local test server without them may skip TLS.
    requireTLS: !smtp.secure && !!smtp.user,
    auth: smtp.user
      ? { user: smtp.user, pass: smtp.password ?? undefined }
      : undefined,
    // A serverless function has seconds, not minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

/** Sends through the SMTP server in `SMTP_HOST`, with nodemailer. */
@Injectable()
export class SmtpEmailSender extends EmailSender {
  private readonly smtp: SmtpConfig | null;
  private readonly from: string | null;
  /** Created on the first send and reused by later sends on the instance. */
  private transport: ReturnType<typeof createSmtpTransport> | null = null;

  constructor(config: ConfigService<AppConfig, true>) {
    super();
    const email = config.get('email', { infer: true });
    this.smtp = email.smtp;
    this.from = email.from;
  }

  async send(email: OutgoingEmail): Promise<void> {
    if (!this.smtp || !this.from) throw new EmailNotConfiguredError();
    this.transport ??= createSmtpTransport(this.smtp);
    await this.transport.sendMail({
      from: this.from,
      to: email.toName ? { name: email.toName, address: email.to } : email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  }
}
