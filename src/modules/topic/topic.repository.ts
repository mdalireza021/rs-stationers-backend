import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { seNameFamily } from '../catalog/se-name.js';
import { SYSTEM_NAME_COLLATION, Topic } from './schemas/topic.schema.js';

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

const IN_ORDER = { displayOrder: 1, title: 1, topicId: 1 } as const;
const WITHOUT_BODY = { body: 0 } as const;

/** MongoDB access for topics. Returns plain objects. */
@Injectable()
export class TopicRepository {
  constructor(
    @InjectModel(Topic.name) private readonly topics: Model<Topic>,
    private readonly ids: IdSequenceService,
  ) {}

  /** A page of topics, published or not, in display order, without bodies. */
  async findPage(
    query: TopicQuery,
    page: PageRequest,
  ): Promise<Page<TopicSummary>> {
    const filter: QueryFilter<Topic> = {};
    if (query.text) {
      const contains = { $regex: escapeRegex(query.text), $options: 'i' };
      filter.$or = [{ systemName: contains }, { title: contains }];
    }
    if (query.published !== undefined) filter.published = query.published;
    const [items, totalCount] = await Promise.all([
      this.topics
        .find(filter, WITHOUT_BODY)
        .sort(IN_ORDER)
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<TopicSummary[]>()
        .exec(),
      this.topics.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  findById(topicId: number): Promise<Topic | null> {
    return this.topics.findOne({ topicId }).lean<Topic>().exec();
  }

  /** The published topic with the system name, ignoring case. */
  findPublishedBySystemName(systemName: string): Promise<Topic | null> {
    return this.topics
      .findOne({ systemName, published: true })
      .collation(SYSTEM_NAME_COLLATION)
      .lean<Topic>()
      .exec();
  }

  findPublishedBySeName(seName: string): Promise<Topic | null> {
    return this.topics
      .findOne({ seName, published: true })
      .lean<Topic>()
      .exec();
  }

  /** The published topics among `topicIds`, without bodies. */
  findPublishedByIds(topicIds: readonly number[]): Promise<TopicSummary[]> {
    if (topicIds.length === 0) return Promise.resolve([]);
    return this.topics
      .find({ topicId: { $in: [...topicIds] }, published: true }, WITHOUT_BODY)
      .lean<TopicSummary[]>()
      .exec();
  }

  /** Published topics in the footer or the top menu, in display order. */
  findMenu(): Promise<TopicSummary[]> {
    return this.topics
      .find(
        {
          published: true,
          $or: [{ includeInFooter: true }, { includeInTopMenu: true }],
        },
        WITHOUT_BODY,
      )
      .sort(IN_ORDER)
      .lean<TopicSummary[]>()
      .exec();
  }

  /** The seNames of other topics that are `base` or `base-<n>`. */
  async findSeNameFamily(
    base: string,
    exceptTopicId: number | null,
  ): Promise<string[]> {
    const topics = await this.topics
      .find(
        {
          seName: seNameFamily(base),
          ...(exceptTopicId === null
            ? {}
            : { topicId: { $ne: exceptTopicId } }),
        },
        { seName: 1 },
      )
      .lean<Pick<Topic, 'seName'>[]>()
      .exec();
    return topics.map((topic) => topic.seName);
  }

  /** Which of `systemNames` topics have, as stored, ignoring case. */
  async findSystemNames(systemNames: readonly string[]): Promise<string[]> {
    const topics = await this.topics
      .find({ systemName: { $in: [...systemNames] } }, { systemName: 1 })
      .collation(SYSTEM_NAME_COLLATION)
      .lean<Pick<Topic, 'systemName'>[]>()
      .exec();
    return topics.map((topic) => topic.systemName);
  }

  /** @throws DuplicateTopicError when another topic has the system name or seName. */
  async create(input: TopicInput): Promise<Topic> {
    const topicId = await this.ids.next(ID_SEQUENCES.TOPIC);
    try {
      const created = await this.topics.create({ ...input, topicId });
      return created.toObject<Topic>();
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
      return await this.topics
        .findOneAndUpdate(
          { topicId },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<Topic>()
        .exec();
    } catch (error) {
      throw duplicateOr(error, input);
    }
  }

  /** Deletes the topic unless it is a system topic. Returns whether it did. */
  async deleteUnlessSystem(topicId: number): Promise<boolean> {
    const result = await this.topics
      .deleteOne({ topicId, system: { $ne: true } })
      .exec();
    return result.deletedCount > 0;
  }
}

function duplicateOr(
  error: unknown,
  input: Pick<Topic, 'systemName' | 'seName'>,
): unknown {
  if (isDuplicateKeyOn(error, 'systemName')) {
    return new DuplicateTopicError('systemName', input.systemName);
  }
  if (isDuplicateKeyOn(error, 'seName')) {
    return new DuplicateTopicError('seName', input.seName);
  }
  return error;
}
