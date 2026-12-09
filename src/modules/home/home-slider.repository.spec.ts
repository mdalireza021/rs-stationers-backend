import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { homeSliders } from '../../database/schema/content.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { SliderLinkType } from './home-slider-link.js';
import {
  HomeSliderRepository,
  type HomeSliderInput,
} from './home-slider.repository.js';

const slide = (extra: Partial<HomeSliderInput> = {}): HomeSliderInput => ({
  pictureUrl: 'https://img/x.jpg',
  mobilePictureUrl: null,
  title: null,
  linkType: SliderLinkType.None,
  entityId: null,
  url: null,
  displayOrder: 0,
  published: true,
  startDate: null,
  endDate: null,
  ...extra,
});

describe('HomeSliderRepository', () => {
  let testDb: TestDatabase;
  let repo: HomeSliderRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new HomeSliderRepository(
      testDb.db,
      new IdSequenceService(testDb.db),
    );
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(homeSliders);
  });

  it('shows only published slides inside their dates, in order, up to the limit', async () => {
    const now = new Date('2026-06-01T00:00:00Z');
    const before = new Date('2026-05-01T00:00:00Z');
    const after = new Date('2026-07-01T00:00:00Z');
    await repo.create(slide({ title: 'second', displayOrder: 2 }));
    await repo.create(
      slide({ title: 'first', displayOrder: 1, startDate: before }),
    );
    await repo.create(slide({ title: 'unpublished', published: false }));
    await repo.create(slide({ title: 'future', startDate: after }));
    await repo.create(slide({ title: 'ended', endDate: now }));
    expect((await repo.findShowing(now, 10)).map((s) => s.title)).toEqual([
      'first',
      'second',
    ]);
    expect(await repo.findShowing(now, 1)).toHaveLength(1);
  });

  it('replaces and deletes', async () => {
    const created = await repo.create(slide({ title: 'a' }));
    expect(
      (await repo.replace(created.sliderId, slide({ title: 'b' })))?.title,
    ).toBe('b');
    expect(await repo.replace(999, slide())).toBeNull();
    expect(await repo.delete(created.sliderId)).toBe(true);
    expect(await repo.findById(created.sliderId)).toBeNull();
    expect(await repo.delete(created.sliderId)).toBe(false);
  });
});
