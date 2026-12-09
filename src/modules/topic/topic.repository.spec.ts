import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { topics } from '../../database/schema/content.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import {
  DuplicateTopicError,
  TopicRepository,
  type TopicInput,
} from './topic.repository.js';

const topic = (
  systemName: string,
  extra: Partial<TopicInput> = {},
): TopicInput => ({
  systemName,
  title: systemName,
  body: '<p>hi</p>',
  seName: systemName.toLowerCase(),
  published: true,
  includeInFooter: false,
  includeInTopMenu: false,
  displayOrder: 0,
  metaTitle: null,
  metaDescription: null,
  metaKeywords: null,
  system: false,
  ...extra,
});

describe('TopicRepository', () => {
  let testDb: TestDatabase;
  let repo: TopicRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new TopicRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(topics);
  });

  it('rejects duplicate system names (any case) and seNames', async () => {
    await repo.create(topic('About'));
    await expect(
      repo.create(topic('ABOUT', { seName: 'other' })),
    ).rejects.toMatchObject({
      field: 'systemName',
    });
    await expect(
      repo.create(topic('Other', { seName: 'about' })),
    ).rejects.toBeInstanceOf(DuplicateTopicError);
  });

  it('pages with a text filter and leaves the body out', async () => {
    await repo.create(topic('About'));
    await repo.create(topic('Shipping_100%'));
    const page = await repo.findPage(
      { text: '100%' },
      { pageNumber: 1, pageSize: 10 },
    );
    expect(page.totalCount).toBe(1);
    expect(page.items[0]).not.toHaveProperty('body');
    expect(
      (
        await repo.findPage(
          { published: false },
          { pageNumber: 1, pageSize: 10 },
        )
      ).totalCount,
    ).toBe(0);
  });

  it('finds published topics by system name ignoring case, and the menu', async () => {
    await repo.create(topic('About', { includeInFooter: true }));
    await repo.create(
      topic('Draft', { published: false, includeInTopMenu: true }),
    );
    expect((await repo.findPublishedBySystemName('aBoUt'))?.systemName).toBe(
      'About',
    );
    expect(await repo.findPublishedBySystemName('Draft')).toBeNull();
    expect((await repo.findMenu()).map((t) => t.systemName)).toEqual(['About']);
    expect(await repo.findSystemNames(['ABOUT', 'x'])).toEqual(['About']);
  });

  it('finds the seName family except one topic', async () => {
    const a = await repo.create(topic('A', { seName: 'a' }));
    await repo.create(topic('A2', { seName: 'a-2' }));
    expect(await repo.findSeNameFamily('a', null)).toHaveLength(2);
    expect(await repo.findSeNameFamily('a', a.topicId)).toEqual(['a-2']);
  });

  it('never deletes a system topic', async () => {
    const sys = await repo.create(topic('Sys', { system: true }));
    const normal = await repo.create(topic('Normal'));
    expect(await repo.deleteUnlessSystem(sys.topicId)).toBe(false);
    expect(await repo.deleteUnlessSystem(normal.topicId)).toBe(true);
    expect(await repo.replace(999, topic('x'))).toBeNull();
  });
});
