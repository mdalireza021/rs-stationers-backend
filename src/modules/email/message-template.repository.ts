import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { messageTemplates } from '../../database/schema/email.js';
import type { EmailTemplate } from './email-message.js';
import type { MessageTemplateRecord } from './schemas/message-template.schema.js';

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

/** PostgreSQL access for message templates. */
@Injectable()
export class MessageTemplateRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The active templates of these emails. */
  async findActive(
    names: readonly EmailTemplate[],
  ): Promise<ActiveMessageTemplate[]> {
    if (names.length === 0) return [];
    return this.db
      .select({
        name: messageTemplates.name,
        subject: messageTemplates.subject,
        body: messageTemplates.body,
      })
      .from(messageTemplates)
      .where(
        and(
          inArray(messageTemplates.name, [...names]),
          eq(messageTemplates.isActive, true),
        ),
      );
  }

  /** Every saved template, without bodies. */
  findAll(): Promise<MessageTemplateSummary[]> {
    return this.db
      .select({
        name: messageTemplates.name,
        subject: messageTemplates.subject,
        isActive: messageTemplates.isActive,
        updatedAt: messageTemplates.updatedAt,
      })
      .from(messageTemplates);
  }

  async findByName(name: EmailTemplate): Promise<MessageTemplateRecord | null> {
    const [template] = await this.db
      .select()
      .from(messageTemplates)
      .where(eq(messageTemplates.name, name));
    return template ?? null;
  }

  /** Saves the template of `name`, creating it if there is none. */
  async save(
    name: EmailTemplate,
    input: MessageTemplateInput,
  ): Promise<MessageTemplateRecord> {
    const [saved] = await this.db
      .insert(messageTemplates)
      .values({ name, ...input })
      .onConflictDoUpdate({ target: messageTemplates.name, set: input })
      .returning();
    return saved;
  }

  /** Returns whether there was a template to delete. */
  async delete(name: EmailTemplate): Promise<boolean> {
    const deleted = await this.db
      .delete(messageTemplates)
      .where(eq(messageTemplates.name, name))
      .returning({ name: messageTemplates.name });
    return deleted.length > 0;
  }
}
