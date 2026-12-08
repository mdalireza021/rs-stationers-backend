import {
  skipOf,
  type Page,
  type PageRequest,
} from '../../../src/common/paging.js';
import { seNameFamily } from '../../../src/modules/catalog/se-name.js';
import type { Topic } from '../../../src/modules/topic/schemas/topic.schema.js';
import {
  DuplicateTopicError,
  type TopicInput,
  type TopicQuery,
  type TopicRepository,
  type TopicSummary,
} from '../../../src/modules/topic/topic.repository.js';

type PublicApi<T> = Pick<T, keyof T>;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const inOrder = (a: Topic, b: Topic) =>
  a.displayOrder - b.displayOrder ||
  a.title.localeCompare(b.title) ||
  a.topicId - b.topicId;

const withoutBody = (topic: Topic): TopicSummary => {
  const summary: Partial<Topic> = structuredClone(topic);
  delete summary.body;
  return summary as TopicSummary;
};

/**
 * The `topics` collection in memory, with its unique system names (ignoring
 * case) and seNames.
 */
export class InMemoryTopicRepository implements PublicApi<TopicRepository> {
  private topics: Topic[] = [];
  private lastId = 0;

  clear(): void {
    this.topics = [];
    this.lastId = 0;
  }

  findPage(query: TopicQuery, page: PageRequest): Promise<Page<TopicSummary>> {
    const text = query.text?.toLowerCase();
    const matches = this.topics
      .filter(
        (t) =>
          (!text ||
            t.systemName.toLowerCase().includes(text) ||
            t.title.toLowerCase().includes(text)) &&
          (query.published === undefined || t.published === query.published),
      )
      .sort(inOrder);
    return Promise.resolve({
      items: matches
        .slice(skipOf(page), skipOf(page) + page.pageSize)
        .map(withoutBody),
      totalCount: matches.length,
    });
  }

  findById(topicId: number): Promise<Topic | null> {
    const topic = this.topics.find((t) => t.topicId === topicId);
    return Promise.resolve(topic ? structuredClone(topic) : null);
  }

  findPublishedBySystemName(systemName: string): Promise<Topic | null> {
    const topic = this.topics.find(
      (t) => t.published && same(t.systemName, systemName),
    );
    return Promise.resolve(topic ? structuredClone(topic) : null);
  }

  findPublishedBySeName(seName: string): Promise<Topic | null> {
    const topic = this.topics.find((t) => t.published && t.seName === seName);
    return Promise.resolve(topic ? structuredClone(topic) : null);
  }

  findPublishedByIds(topicIds: readonly number[]): Promise<TopicSummary[]> {
    return Promise.resolve(
      this.topics
        .filter((t) => t.published && topicIds.includes(t.topicId))
        .map(withoutBody),
    );
  }

  findMenu(): Promise<TopicSummary[]> {
    return Promise.resolve(
      this.topics
        .filter((t) => t.published && (t.includeInFooter || t.includeInTopMenu))
        .sort(inOrder)
        .map(withoutBody),
    );
  }

  findSeNameFamily(
    base: string,
    exceptTopicId: number | null,
  ): Promise<string[]> {
    const family = seNameFamily(base);
    return Promise.resolve(
      this.topics
        .filter((t) => t.topicId !== exceptTopicId && family.test(t.seName))
        .map((t) => t.seName),
    );
  }

  findSystemNames(systemNames: readonly string[]): Promise<string[]> {
    return Promise.resolve(
      this.topics
        .filter((t) => systemNames.some((name) => same(name, t.systemName)))
        .map((t) => t.systemName),
    );
  }

  create(input: TopicInput): Promise<Topic> {
    const duplicate = this.duplicate(input, null);
    if (duplicate) return Promise.reject(duplicate);
    const now = new Date();
    const topic: Topic = {
      ...structuredClone(input),
      topicId: ++this.lastId,
      createdAt: now,
      updatedAt: now,
    };
    this.topics.push(topic);
    return Promise.resolve(structuredClone(topic));
  }

  replace(
    topicId: number,
    input: Omit<TopicInput, 'system'>,
  ): Promise<Topic | null> {
    const topic = this.topics.find((t) => t.topicId === topicId);
    if (!topic) return Promise.resolve(null);
    const duplicate = this.duplicate(input, topicId);
    if (duplicate) return Promise.reject(duplicate);
    Object.assign(topic, structuredClone(input), { updatedAt: new Date() });
    return Promise.resolve(structuredClone(topic));
  }

  deleteUnlessSystem(topicId: number): Promise<boolean> {
    const before = this.topics.length;
    this.topics = this.topics.filter((t) => t.topicId !== topicId || t.system);
    return Promise.resolve(this.topics.length < before);
  }

  private duplicate(
    input: Pick<Topic, 'systemName' | 'seName'>,
    topicId: number | null,
  ): DuplicateTopicError | null {
    const others = this.topics.filter((t) => t.topicId !== topicId);
    if (others.some((t) => same(t.systemName, input.systemName))) {
      return new DuplicateTopicError('systemName', input.systemName);
    }
    if (others.some((t) => t.seName === input.seName)) {
      return new DuplicateTopicError('seName', input.seName);
    }
    return null;
  }
}
