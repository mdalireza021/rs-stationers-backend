import type { EmailTemplate } from '../../../src/modules/email/email-message.js';
import type {
  ActiveMessageTemplate,
  MessageTemplateInput,
  MessageTemplateRepository,
  MessageTemplateSummary,
} from '../../../src/modules/email/message-template.repository.js';
import type { MessageTemplateRecord } from '../../../src/modules/email/schemas/message-template.schema.js';

type PublicApi<T> = Pick<T, keyof T>;

/** The `message_templates` collection in memory. */
export class InMemoryMessageTemplateRepository implements PublicApi<MessageTemplateRepository> {
  private templates = new Map<EmailTemplate, MessageTemplateRecord>();

  clear(): void {
    this.templates.clear();
  }

  findActive(
    names: readonly EmailTemplate[],
  ): Promise<ActiveMessageTemplate[]> {
    return Promise.resolve(
      [...this.templates.values()]
        .filter((t) => names.includes(t.name) && t.isActive)
        .map(({ name, subject, body }) => ({ name, subject, body })),
    );
  }

  findAll(): Promise<MessageTemplateSummary[]> {
    return Promise.resolve(
      [...this.templates.values()].map(
        ({ name, subject, isActive, updatedAt }) => ({
          name,
          subject,
          isActive,
          updatedAt,
        }),
      ),
    );
  }

  findByName(name: EmailTemplate): Promise<MessageTemplateRecord | null> {
    const template = this.templates.get(name);
    return Promise.resolve(template ? structuredClone(template) : null);
  }

  save(
    name: EmailTemplate,
    input: MessageTemplateInput,
  ): Promise<MessageTemplateRecord> {
    const now = new Date();
    const saved: MessageTemplateRecord = {
      ...input,
      name,
      createdAt: this.templates.get(name)?.createdAt ?? now,
      updatedAt: now,
    };
    this.templates.set(name, saved);
    return Promise.resolve(structuredClone(saved));
  }

  delete(name: EmailTemplate): Promise<boolean> {
    return Promise.resolve(this.templates.delete(name));
  }
}
