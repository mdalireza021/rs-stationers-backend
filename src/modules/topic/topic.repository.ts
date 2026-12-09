import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  getTableColumns,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { omit } from '../../common/utils/omit.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { topics } from '../../database/schema/content.js';
import { seNameFamily } from '../catalog/se-name.js';
import type { Topic } from './schemas/topic.schema.js';

/** What an administrator saves of a topic. */
export type TopicInput = Omit<Topic, 'topicId' | 'createdAt' | 'updatedAt'>;

/** A topic without its body, for lists. */
export type TopicSummary = Omit<Topic, 'body'>;

/** Filters of the admin topic list. */
export interface TopicQuery {
  /** Part of the system name or title, any case. */
  text?: string;
  published?: boolean;
}

/** Another topic has the system name or the seName. */
export class DuplicateTopicError extends Error {
  constructor(
    readonly field: 'systemName' | 'seName',
    readonly value: string,
  ) {
    super(`Another topic has the ${field} ${value}`);
  }
}

/** Names of the unique indexes, for duplicate detection. */
export const TOPIC_SYSTEM_NAME_UNIQUE = 'topics_system_name_uq';
export const TOPIC_SE_NAME_UNIQUE = 'topics_se_name_uq';

const IN_ORDER = [
  asc(topics.displayOrder),
  asc(topics.title),
  asc(topics.topicId),
];

const SUMMARY_COLUMNS = omit(getTableColumns(topics), 'body');

/** PostgreSQL access for topics. */
@Injectable()
export class TopicRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** A page of topics, published or not, in display order, without bodies. */
  async findPage(
    query: TopicQuery,
    page: PageRequest,
  ): Promise<Page<TopicSummary>> {
    const filters: (SQL | undefined)[] = [];
    if (query.text) {
      const contains = containsPattern(query.text);
      filters.push(
        or(ilike(topics.systemName, contains), ilike(topics.title, contains)),
      );
    }
    if (query.published !== undefined) {
      filters.push(eq(topics.published, query.published));
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select(SUMMARY_COLUMNS)
        .from(topics)
        .where(where)
        .orderBy(...IN_ORDER)
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(topics).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  async findById(topicId: number): Promise<Topic | null> {
    const [topic] = await this.db
      .select()
      .from(topics)
      .where(eq(topics.topicId, topicId));
    return topic ?? null;
  }

  /** The published topic with the system name, ignoring case. */
  async findPublishedBySystemName(systemName: string): Promise<Topic | null> {
    const [topic] = await this.db
      .select()
      .from(topics)
      .where(
        and(
          sql`lower(${topics.systemName}) = lower(${systemName})`,
          eq(topics.published, true),
        ),
      );
    return topic ?? null;
  }

  async findPublishedBySeName(seName: string): Promise<Topic | null> {
    const [topic] = await this.db
      .select()
      .from(topics)
      .where(and(eq(topics.seName, seName), eq(topics.published, true)));
    return topic ?? null;
  }

  /** The published topics among `topicIds`, without bodies. */
  async findPublishedByIds(
    topicIds: readonly number[],
  ): Promise<TopicSummary[]> {
    if (topicIds.length === 0) return [];
    return this.db
      .select(SUMMARY_COLUMNS)
      .from(topics)
      .where(
        and(inArray(topics.topicId, [...topicIds]), eq(topics.published, true)),
      );
  }

  /** Published topics in the footer or the top menu, in display order. */
  async findMenu(): Promise<TopicSummary[]> {
    return this.db
      .select(SUMMARY_COLUMNS)
      .from(topics)
      .where(
        and(
          eq(topics.published, true),
          or(
            eq(topics.includeInFooter, true),
            eq(topics.includeInTopMenu, true),
          ),
        ),
      )
      .orderBy(...IN_ORDER);
  }

  /** The seNames of other topics that are `base` or `base-<n>`. */
  async findSeNameFamily(
    base: string,
    exceptTopicId: number | null,
  ): Promise<string[]> {
    const rows = await this.db
      .select({ seName: topics.seName })
      .from(topics)
      .where(
        and(
          sql`${topics.seName} ~ ${seNameFamily(base).source}`,
          exceptTopicId === null
            ? undefined
            : ne(topics.topicId, exceptTopicId),
        ),
      );
    return rows.map((topic) => topic.seName);
  }

  /** Which of `systemNames` topics have, as stored, ignoring case. */
  async findSystemNames(systemNames: readonly string[]): Promise<string[]> {
    if (systemNames.length === 0) return [];
    const rows = await this.db
      .select({ systemName: topics.systemName })
      .from(topics)
      .where(
        inArray(
          sql`lower(${topics.systemName})`,
          systemNames.map((name) => name.toLowerCase()),
        ),
      );
    return rows.map((topic) => topic.systemName);
  }

  /** @throws DuplicateTopicError when another topic has the system name or seName. */
  async create(input: TopicInput): Promise<Topic> {
    const topicId = await this.ids.next(ID_SEQUENCES.TOPIC);
    try {
      const [created] = await this.db
        .insert(topics)
        .values({ ...input, topicId })
        .returning();
      return created;
    } catch (error) {
      throw duplicateOr(error, input);
    }
  }

  /**
   * Replaces what an administrator saves of the topic, keeping whether it
   * is a system topic. Returns null when there is no such topic.
   * @throws DuplicateTopicError when another topic has the system name or seName.
   */
  async replace(
    topicId: number,
    input: Omit<TopicInput, 'system'>,
  ): Promise<Topic | null> {
    try {
      const [updated] = await this.db
        .update(topics)
        .set(input)
        .where(eq(topics.topicId, topicId))
        .returning();
      return updated ?? null;
    } catch (error) {
      throw duplicateOr(error, input);
    }
  }

  /** Deletes the topic unless it is a system topic. Returns whether it did. */
  async deleteUnlessSystem(topicId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(topics)
      .where(and(eq(topics.topicId, topicId), eq(topics.system, false)))
      .returning({ id: topics.topicId });
    return deleted.length > 0;
  }
}

function duplicateOr(
  error: unknown,
  input: Pick<Topic, 'systemName' | 'seName'>,
): unknown {
  if (isDuplicateKeyOn(error, TOPIC_SYSTEM_NAME_UNIQUE)) {
    return new DuplicateTopicError('systemName', input.systemName);
  }
  if (isDuplicateKeyOn(error, TOPIC_SE_NAME_UNIQUE)) {
    return new DuplicateTopicError('seName', input.seName);
  }
  return error;
}
