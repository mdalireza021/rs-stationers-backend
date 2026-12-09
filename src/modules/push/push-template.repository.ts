import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  pushEventTemplates,
  pushTemplates,
} from '../../database/schema/system.js';
import type { PushEventTemplate, PushTemplate } from './schemas/push.schema.js';

/** What an administrator saves of a campaign template. */
export type PushTemplateInput = Omit<
  PushTemplate,
  'templateId' | 'createdAt' | 'updatedAt'
>;

/** What an administrator saves of an order push's wording. */
export type PushEventTemplateInput = Pick<
  PushEventTemplate,
  'event' | 'title' | 'body' | 'enabled'
>;

/** PostgreSQL access for campaign templates and order push wording. */
@Injectable()
export class PushTemplateRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  findAll(): Promise<PushTemplate[]> {
    return this.db
      .select()
      .from(pushTemplates)
      .orderBy(asc(pushTemplates.name), asc(pushTemplates.templateId));
  }

  async findById(templateId: number): Promise<PushTemplate | null> {
    const [template] = await this.db
      .select()
      .from(pushTemplates)
      .where(eq(pushTemplates.templateId, templateId));
    return template ?? null;
  }

  async create(input: PushTemplateInput): Promise<PushTemplate> {
    const templateId = await this.ids.next(ID_SEQUENCES.PUSH_TEMPLATE);
    const [created] = await this.db
      .insert(pushTemplates)
      .values({ ...input, templateId })
      .returning();
    return created;
  }

  /** Returns null when there is no such template. */
  async replace(
    templateId: number,
    input: PushTemplateInput,
  ): Promise<PushTemplate | null> {
    const [updated] = await this.db
      .update(pushTemplates)
      .set(input)
      .where(eq(pushTemplates.templateId, templateId))
      .returning();
    return updated ?? null;
  }

  /** Returns whether there was such a template. */
  async delete(templateId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(pushTemplates)
      .where(eq(pushTemplates.templateId, templateId))
      .returning({ id: pushTemplates.templateId });
    return deleted.length > 0;
  }

  findEventTemplates(): Promise<PushEventTemplate[]> {
    return this.db.select().from(pushEventTemplates);
  }

  async findEventTemplate(event: string): Promise<PushEventTemplate | null> {
    const [row] = await this.db
      .select()
      .from(pushEventTemplates)
      .where(eq(pushEventTemplates.event, event));
    return row ?? null;
  }

  /** Saves the wording, replacing any before. */
  async saveEventTemplate(
    input: PushEventTemplateInput,
  ): Promise<PushEventTemplate> {
    const [saved] = await this.db
      .insert(pushEventTemplates)
      .values(input)
      .onConflictDoUpdate({
        target: pushEventTemplates.event,
        set: {
          title: input.title,
          body: input.body,
          enabled: input.enabled,
          updatedAt: new Date(),
        },
      })
      .returning();
    return saved;
  }

  /** Back to the default wording. Returns whether it had been changed. */
  async deleteEventTemplate(event: string): Promise<boolean> {
    const deleted = await this.db
      .delete(pushEventTemplates)
      .where(eq(pushEventTemplates.event, event))
      .returning({ event: pushEventTemplates.event });
    return deleted.length > 0;
  }
}
