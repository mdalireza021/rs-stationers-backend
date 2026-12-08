import type {
  AdminTopicDto,
  AdminTopicSummaryDto,
} from './dto/admin-topic.dto.js';
import type { TopicDetailsDto, TopicMenuItemDto } from './dto/topic.dto.js';
import type { TopicSummary } from './topic.repository.js';
import type { Topic } from './schemas/topic.schema.js';

export const toAdminTopicSummaryDto = (
  topic: TopicSummary,
): AdminTopicSummaryDto => ({
  topicId: topic.topicId,
  systemName: topic.systemName,
  title: topic.title,
  seName: topic.seName,
  published: topic.published,
  includeInFooter: topic.includeInFooter,
  includeInTopMenu: topic.includeInTopMenu,
  displayOrder: topic.displayOrder,
  system: topic.system,
  updatedAt: topic.updatedAt ?? null,
});

export const toAdminTopicDto = (topic: Topic): AdminTopicDto => ({
  ...toAdminTopicSummaryDto(topic),
  body: topic.body,
  metaTitle: topic.metaTitle,
  metaDescription: topic.metaDescription,
  metaKeywords: topic.metaKeywords,
  createdAt: topic.createdAt ?? null,
});

export const toTopicMenuItemDto = (topic: TopicSummary): TopicMenuItemDto => ({
  Id: topic.topicId,
  SystemName: topic.systemName,
  Title: topic.title,
  SeName: topic.seName,
  IncludeInFooter: topic.includeInFooter,
  IncludeInTopMenu: topic.includeInTopMenu,
  DisplayOrder: topic.displayOrder,
});

export const toTopicDetailsDto = (topic: Topic): TopicDetailsDto => ({
  Id: topic.topicId,
  SystemName: topic.systemName,
  Title: topic.title,
  Body: topic.body,
  SeName: topic.seName,
  MetaTitle: topic.metaTitle,
  MetaDescription: topic.metaDescription,
  MetaKeywords: topic.metaKeywords,
});
