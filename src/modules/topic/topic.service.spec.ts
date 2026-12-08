import { NotFoundException } from '@nestjs/common';
import type { TopicRepository } from './topic.repository.js';
import { TopicService } from './topic.service.js';

describe('TopicService', () => {
  const topics = {
    findPublishedBySystemName: vi.fn(),
    findPublishedBySeName: vi.fn(),
  };
  const service = new TopicService(topics as unknown as TopicRepository);

  beforeEach(() => vi.resetAllMocks());

  it('looks up nothing longer than any topic could be', async () => {
    await expect(service.bySystemName('x'.repeat(401))).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.bySeName('x'.repeat(401))).rejects.toThrow(
      NotFoundException,
    );
    expect(topics.findPublishedBySystemName).not.toHaveBeenCalled();
    expect(topics.findPublishedBySeName).not.toHaveBeenCalled();
  });
});
