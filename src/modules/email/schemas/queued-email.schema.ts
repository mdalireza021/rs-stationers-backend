import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { EmailTemplate } from '../email-message.js';

/** Sent emails are kept this long for the admin list, then removed. */
export const SENT_EMAIL_RETENTION_SECONDS = 30 * 24 * 60 * 60;

/**
 * An email in the outbox, as nopCommerce's queued emails. Features write it
 * in the same transaction as the change it tells about; it is sent right
 * after the response, and the send-emails job retries failures.
 */
@Schema({ collection: 'queued_emails', timestamps: true })
export class QueuedEmail {
  @Prop({ type: Number, required: true, unique: true })
  queuedEmailId: number;

  @Prop({ type: String, required: true, enum: Object.values(EmailTemplate) })
  template: EmailTemplate;

  @Prop({ type: String, required: true })
  to: string;

  @Prop({ type: String, default: null })
  toName: string | null;

  @Prop({ type: String, required: true })
  subject: string;

  @Prop({ type: String, required: true })
  html: string;

  @Prop({ type: String, required: true })
  text: string;

  @Prop({ type: Number, default: null })
  orderId: number | null;

  @Prop({ type: Number, default: null })
  customerId: number | null;

  /**
   * Attempts so far, counted when each starts, so one cut short by a crash
   * counts too.
   */
  @Prop({ type: Number, default: 0 })
  sentTries: number;

  /** When it was sent; null while queued. */
  @Prop({ type: Date, default: null })
  sentAt: Date | null;

  /** It is not sent before this time: when queued, later after a failure. */
  @Prop({ type: Date, required: true })
  nextAttemptAt: Date;

  /** Claimed by a send-emails run until then, so runs never send it twice. */
  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  /**
   * Names the attempt that holds the email: only it may record a failure, so
   * a run whose claim ran out cannot undo what a later one recorded. Null
   * when no attempt holds it.
   */
  @Prop({ type: String, default: null })
  claimId?: string | null;

  /** Why the last attempt failed. */
  @Prop({ type: String, default: null })
  lastError: string | null;

  /**
   * True when the body was never stored because it held a secret (a password
   * recovery link): `html` and `text` are placeholders. Such an email is sent
   * once, straight away, never by the send-emails job, and cannot be
   * requeued. Emails saved before this field existed are not redacted.
   */
  @Prop({ type: Boolean, default: false })
  redacted?: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type QueuedEmailDocument = HydratedDocument<QueuedEmail>;
export const QueuedEmailSchema = SchemaFactory.createForClass(QueuedEmail);

// What the job claims next: unsent (sentAt null) and due.
QueuedEmailSchema.index({ sentAt: 1, nextAttemptAt: 1 });
QueuedEmailSchema.index({ createdAt: -1 });
QueuedEmailSchema.index({ orderId: 1 });
// Removes sent emails after a while; queued ones (sentAt null) stay.
QueuedEmailSchema.index(
  { sentAt: 1 },
  { expireAfterSeconds: SENT_EMAIL_RETENTION_SECONDS },
);
