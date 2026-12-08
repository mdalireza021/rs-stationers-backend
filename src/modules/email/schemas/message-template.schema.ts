import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { EmailTemplate } from '../email-message.js';

/**
 * How an administrator words one of the store's emails, as nopCommerce's
 * message templates: a subject and an HTML body with `%Token%` values. One
 * per email, keyed by its name. Without an active one, the coded email is
 * sent.
 */
@Schema({ collection: 'message_templates', timestamps: true })
export class MessageTemplateRecord {
  @Prop({
    type: String,
    required: true,
    unique: true,
    enum: Object.values(EmailTemplate),
  })
  name: EmailTemplate;

  /** Plain text with tokens, on one line. */
  @Prop({ type: String, required: true })
  subject: string;

  /** HTML with tokens, sanitized when saved. */
  @Prop({ type: String, required: true })
  body: string;

  /** Off: the coded email is sent, and the template is kept. */
  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type MessageTemplateDocument = HydratedDocument<MessageTemplateRecord>;
export const MessageTemplateSchema = SchemaFactory.createForClass(
  MessageTemplateRecord,
);
