import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { manufacturers } from '../../database/schema/catalog.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import {
  ManufacturerRepository,
  type ManufacturerInput,
} from './manufacturer.repository.js';

const input = (
  name: string,
  extra: Partial<ManufacturerInput> = {},
): ManufacturerInput => ({
  name,
  seName: name.toLowerCase(),
  description: null,
  pictureUrl: null,
  published: true,
  displayOrder: 0,
  ...extra,
});

describe('ManufacturerRepository', () => {
  let testDb: TestDatabase;
  let repo: ManufacturerRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new ManufacturerRepository(
      testDb.db,
      new IdSequenceService(testDb.db),
    );
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(manufacturers);
  });

  it('hides unpublished and deleted brands from the storefront reads', async () => {
    const shown = await repo.create(input('Pilot'));
    const hidden = await repo.create(input('Hidden', { published: false }));
    const gone = await repo.create(input('Gone'));
    await repo.softDelete(gone.manufacturerId);

    expect((await repo.findPublished()).map((m) => m.name)).toEqual(['Pilot']);
    expect(await repo.findPublishedById(hidden.manufacturerId)).toBeNull();
    expect(
      (
        await repo.findPublishedByIds([
          shown.manufacturerId,
          gone.manufacturerId,
        ])
      ).length,
    ).toBe(1);
    expect(await repo.findPublishedByIds([])).toEqual([]);
    expect((await repo.findAll()).map((m) => m.name).sort()).toEqual([
      'Hidden',
      'Pilot',
    ]);
  });

  it('rejects a duplicate seName and finds the family', async () => {
    await repo.create(input('Pilot'));
    await expect(
      repo.create(input('P2', { seName: 'pilot' })),
    ).rejects.toBeInstanceOf(DuplicateSeNameError);
    await repo.create(input('P3', { seName: 'pilot-2' }));
    expect((await repo.findSeNameFamily('pilot')).length).toBe(2);
  });

  it('updates and reports missing rows', async () => {
    const m = await repo.create(input('Pilot'));
    expect(
      (await repo.update(m.manufacturerId, input('Pilot', { displayOrder: 5 })))
        ?.displayOrder,
    ).toBe(5);
    expect(await repo.update(999, input('X'))).toBeNull();
    expect(await repo.softDelete(999)).toBe(false);
  });
});
