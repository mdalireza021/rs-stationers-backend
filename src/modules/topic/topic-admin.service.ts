import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { sanitizeContentHtml } from '../../common/utils/html-sanitizer.js';
import { slugify } from '../../common/utils/slug.util.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { firstFreeSeName } from '../catalog/se-name.js';
import { DEFAULT_TOPICS } from './default-topics.js';
import type {
  AdminTopicDto,
  AdminTopicListQueryDto,
  AdminTopicPageDto,
  TopicFormDto,
} from './dto/admin-topic.dto.js';
import { toAdminTopicDto, toAdminTopicSummaryDto } from './topic.mapper.js';
import {
  DuplicateTopicError,
  type TopicInput,
  TopicRepository,
} from './topic.repository.js';
import type { Topic } from './schemas/topic.schema.js';

export const TOPIC_IN_USE_MESSAGE = 'The topic cannot be saved';
export const SYSTEM_TOPIC_MESSAGE = 'A system topic cannot change that';
export const SENAME_EMPTY_ERROR = 'seName must contain a letter or a digit';

/** How often a seName made from the title is tried when others take it first. */
export const MAX_SENAME_ATTEMPTS = 3;

const notFound = (topicId: number): NotFoundException =>
  new NotFoundException({
    message: 'Topic not found',
    errors: [`There is no topic with id ${topicId}`],
  });

const systemTopic = (error: string): ConflictException =>
  new ConflictException({ message: SYSTEM_TOPIC_MESSAGE, errors: [error] });

const taken = (error: DuplicateTopicError): ConflictException =>
  new ConflictException({
    message: TOPIC_IN_USE_MESSAGE,
    errors: [`Another topic has the ${error.field} ${error.value}`],
  });

/** What the store saves for the form, but the seName. */
type TopicContent = Omit<TopicInput, 'seName' | 'system'>;

const toContent = (form: TopicFormDto): TopicContent => ({
  systemName: form.systemName,
  title: form.title,
  body: sanitizeContentHtml(form.body ?? ''),
  published: form.published ?? true,
  includeInFooter: form.includeInFooter ?? false,
  includeInTopMenu: form.includeInTopMenu ?? false,
  displayOrder: form.displayOrder ?? 0,
  metaTitle: form.metaTitle ?? null,
  metaDescription: form.metaDescription ?? null,
  metaKeywords: form.metaKeywords ?? null,
});

/**
 * Topics (content pages) for administrators, as nopCommerce's. Bodies are
 * sanitized when saved. System topics, which the store links to, cannot be
 * deleted and keep their system name.
 */
@Injectable()
export class TopicAdminService {
  constructor(private readonly topics: TopicRepository) {}

  /** A page of topics, published or not, in display order, without bodies. */
  async list(query: AdminTopicListQueryDto): Promise<AdminTopicPageDto> {
    const page = { pageNumber: query.pageNumber, pageSize: query.pageSize };
    const { items, totalCount } = await this.topics.findPage(
      {
        text: query.q || undefined,
        published:
          query.published === undefined
            ? undefined
            : query.published === 'true',
      },
      page,
    );
    return {
      items: items.map(toAdminTopicSummaryDto),
      ...page,
      totalCount,
      totalPages: totalPages(totalCount, page.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such topic. */
  async get(topicId: number): Promise<AdminTopicDto> {
    const topic = await this.topics.findById(topicId);
    if (!topic) throw notFound(topicId);
    return toAdminTopicDto(topic);
  }

  /**
   * @throws BadRequestException when the seName (or the title it comes
   *   from) has no letter or digit.
   * @throws ConflictException when another topic has the system name or
   *   the seName given.
   */
  async create(form: TopicFormDto): Promise<AdminTopicDto> {
    try {
      return toAdminTopicDto(
        await this.insert(toContent(form), form.seName ?? null, false),
      );
    } catch (error) {
      throw error instanceof DuplicateTopicError ? taken(error) : error;
    }
  }

  /**
   * Replaces the topic. Without a seName it keeps its own.
   * @throws NotFoundException when there is no such topic.
   * @throws BadRequestException when the seName has no letter or digit.
   * @throws ConflictException when another topic has the system name or
   *   seName, or the system name of a system topic would change.
   */
  async update(topicId: number, form: TopicFormDto): Promise<AdminTopicDto> {
    const stored = await this.topics.findById(topicId);
    if (!stored) throw notFound(topicId);
    if (stored.system && form.systemName !== stored.systemName) {
      throw systemTopic(
        `Topic ${topicId} is a system topic; its systemName stays ${stored.systemName}`,
      );
    }
    const seName =
      form.seName == null ? stored.seName : checkedSeName(form.seName);
    try {
      const saved = await this.topics.replace(topicId, {
        ...toContent(form),
        seName,
      });
      if (!saved) throw notFound(topicId);
      return toAdminTopicDto(saved);
    } catch (error) {
      throw error instanceof DuplicateTopicError ? taken(error) : error;
    }
  }

  /**
   * @throws NotFoundException when there is no such topic.
   * @throws ConflictException for a system topic.
   */
  async delete(topicId: number): Promise<void> {
    const stored = await this.topics.findById(topicId);
    if (!stored) throw notFound(topicId);
    if (stored.system) {
      throw systemTopic(
        `Topic ${topicId} is a system topic; unpublish it instead`,
      );
    }
    // Deleted by someone else meanwhile.
    if (!(await this.topics.deleteUnlessSystem(topicId))) {
      throw notFound(topicId);
    }
  }

  /**
   * Adds the default system topics that are missing, matching system names
   * without case. Never changes an existing topic.
   * @returns the system names added.
   */
  async insertMissingDefaults(): Promise<string[]> {
    const existing = new Set(
      (
        await this.topics.findSystemNames(
          DEFAULT_TOPICS.map((topic) => topic.systemName),
        )
      ).map((name) => name.toLowerCase()),
    );
    const added: string[] = [];
    for (const topic of DEFAULT_TOPICS) {
      if (existing.has(topic.systemName.toLowerCase())) continue;
      try {
        await this.insert(
          {
            systemName: topic.systemName,
            title: topic.title,
            body: sanitizeContentHtml(topic.body),
            published: true,
            includeInFooter: true,
            includeInTopMenu: false,
            displayOrder: topic.displayOrder,
            metaTitle: null,
            metaDescription: null,
            metaKeywords: null,
          },
          null,
          true,
        );
        added.push(topic.systemName);
      } catch (error) {
        // Added meanwhile, by someone else.
        if (
          !(error instanceof DuplicateTopicError) ||
          error.field !== 'systemName'
        ) {
          throw error;
        }
      }
    }
    return added;
  }

  /**
   * Saves a new topic. A seName the administrator chose is kept as it is;
   * one made from the title becomes the first free of `title`, `title-2`,
   * ..., tried again when another topic takes it first.
   * @throws DuplicateTopicError when another topic has the system name or
   *   the seName chosen.
   */
  private async insert(
    content: TopicContent,
    chosenSeName: string | null,
    system: boolean,
  ): Promise<Topic> {
    if (chosenSeName !== null) {
      const seName = checkedSeName(chosenSeName);
      return this.topics.create({ ...content, seName, system });
    }
    const base = checkedSeName(content.title);
    for (let attempt = 1; ; attempt++) {
      const others = await this.topics.findSeNameFamily(base, null);
      const seName = firstFreeSeName(base, new Set(others));
      try {
        return await this.topics.create({ ...content, seName, system });
      } catch (error) {
        const lostRace =
          error instanceof DuplicateTopicError &&
          error.field === 'seName' &&
          attempt < MAX_SENAME_ATTEMPTS;
        if (!lostRace) throw error;
      }
    }
  }
}

/**
 * `text` made URL-safe.
 * @throws BadRequestException when nothing is left.
 */
function checkedSeName(text: string): string {
  const seName = slugify(text);
  if (!seName) {
    throw new BadRequestException({
      message: VALIDATION_ERROR_MESSAGE,
      errors: [SENAME_EMPTY_ERROR],
    });
  }
  return seName;
}
