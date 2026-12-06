import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { EmailTemplate } from './email-message.js';
import { MessageTemplateRecord } from './schemas/message-template.schema.js';

/** What an administrator saves of a template. */
export type MessageTemplateInput = Pick<
  MessageTemplateRecord,
  'subject' | 'body' | 'isActive'
>;

/** A template as the outbox uses it. */
export type ActiveMessageTemplate = Pick<
  MessageTemplateRecord,
  'name' | 'subject' | 'body'
>;

/** A template in the admin list, without its body. */
export type MessageTemplateSummary = Pick<
  MessageTemplateRecord,
  'name' | 'subject' | 'isActive' | 'updatedAt'
>;

const NO_ID = { _id: 0, __v: 0 } as const;

/** MongoDB access for message templates. Returns plain objects. */
@Injectable()
export class MessageTemplateRepository {
  constructor(
    @InjectModel(MessageTemplateRecord.name)
    private readonly templates: Model<MessageTemplateRecord>,
  ) {}

  /** The active templates of these emails. */
  findActive(
    names: readonly EmailTemplate[],
  ): Promise<ActiveMessageTemplate[]> {
    return this.templates
      .find(
        { name: { $in: names }, isActive: true },
        { name: 1, subject: 1, body: 1, _id: 0 },
      )
      .lean<ActiveMessageTemplate[]>()
      .exec();
  }

  /** Every saved template, without bodies. */
  findAll(): Promise<MessageTemplateSummary[]> {
    return this.templates
      .find({}, { name: 1, subject: 1, isActive: 1, updatedAt: 1, _id: 0 })
      .lean<MessageTemplateSummary[]>()
      .exec();
  }

  findByName(name: EmailTemplate): Promise<MessageTemplateRecord | null> {
    return this.templates
      .findOne({ name }, NO_ID)
      .lean<MessageTemplateRecord>()
      .exec();
  }

  /** Saves the template of `name`, creating it if there is none. */
  save(
    name: EmailTemplate,
    input: MessageTemplateInput,
  ): Promise<MessageTemplateRecord> {
    return this.templates
      .findOneAndUpdate(
        { name },
        { $set: input },
        {
          upsert: true,
          returnDocument: 'after',
          runValidators: true,
          projection: NO_ID,
        },
      )
      .lean<MessageTemplateRecord>()
      .orFail()
      .exec();
  }

  /** Returns whether there was a template to delete. */
  async delete(name: EmailTemplate): Promise<boolean> {
    const result = await this.templates.deleteOne({ name }).exec();
    return result.deletedCount > 0;
  }
}
