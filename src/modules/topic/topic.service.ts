import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  TopicDetailsResponseDto,
  TopicMenuResponseDto,
} from './dto/topic.dto.js';
import { toTopicDetailsDto, toTopicMenuItemDto } from './topic.mapper.js';
import { TopicRepository } from './topic.repository.js';
import type { Topic } from './schemas/topic.schema.js';

/** Longest system name or seName looked up; longer ones match no topic. */
const MAX_LOOKUP_LENGTH = 400;

const notFound = (what: string): NotFoundException =>
  new NotFoundException({
    message: 'Topic not found',
    errors: [`There is no published topic ${what}`],
  });

/** Published topics for the site and the apps, in the mobile app's envelope. */
@Injectable()
export class TopicService {
  constructor(private readonly topics: TopicRepository) {}

  /** Published topics in the footer or the top menu, in display order. */
  async menu(): Promise<TopicMenuResponseDto> {
    const topics = await this.topics.findMenu();
    return {
      Data: topics.map(toTopicMenuItemDto),
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /** @throws NotFoundException when no published topic has the system name. */
  async bySystemName(systemName: string): Promise<TopicDetailsResponseDto> {
    const topic =
      systemName.length > MAX_LOOKUP_LENGTH
        ? null
        : await this.topics.findPublishedBySystemName(systemName);
    return page(topic, `with the system name ${systemName}`);
  }

  /** @throws NotFoundException when no published topic has the seName. */
  async bySeName(seName: string): Promise<TopicDetailsResponseDto> {
    const topic =
      seName.length > MAX_LOOKUP_LENGTH
        ? null
        : await this.topics.findPublishedBySeName(seName);
    return page(topic, `with the seName ${seName}`);
  }
}

function page(topic: Topic | null, what: string): TopicDetailsResponseDto {
  if (!topic) throw notFound(what);
  return {
    Data: toTopicDetailsDto(topic),
    Message: DEFAULT_SUCCESS_MESSAGE,
    ErrorList: [''],
  };
}
