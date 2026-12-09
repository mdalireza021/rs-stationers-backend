import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { categories } from '../../database/schema/catalog.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import {
  CategoryRepository,
  type CategoryInput,
} from './category.repository.js';

const input = (
  name: string,
  extra: Partial<CategoryInput> = {},
): CategoryInput => ({
  name,
  seName: name.toLowerCase(),
  description: null,
  parentCategoryId: null,
  pictureUrl: null,
  published: true,
  displayOrder: 0,
  showOnHomepage: false,
  includeInTopMenu: true,
  ...extra,
});

describe('CategoryRepository', () => {
  let testDb: TestDatabase;
  let repo: CategoryRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new CategoryRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(categories);
  });

  it('creates with a public id and lowercases the seName', async () => {
    const created = await repo.create(input('Pens', { seName: ' PENS ' }));
    expect(created.seName).toBe('pens');
    expect(created.categoryId).toBeGreaterThan(0);
    expect(await repo.findById(created.categoryId)).toMatchObject({
      name: 'Pens',
    });
  });

  it('rejects a duplicate seName', async () => {
    await repo.create(input('Pens'));
    await expect(
      repo.create(input('Other', { seName: 'pens' })),
    ).rejects.toBeInstanceOf(DuplicateSeNameError);
  });

  it('finds the seName family, deleted ones included', async () => {
    const a = await repo.create(input('Pens'));
    await repo.create(input('Pens 2', { seName: 'pens-2' }));
    await repo.create(input('Pencils', { seName: 'pencils' }));
    await repo.softDelete(a.categoryId);
    const family = await repo.findSeNameFamily('pens');
    expect(family.map((f) => f.seName).sort()).toEqual(['pens', 'pens-2']);
  });

  it('soft-delete hides the category and moves children up', async () => {
    const root = await repo.create(input('Root'));
    const mid = await repo.create(
      input('Mid', { parentCategoryId: root.categoryId }),
    );
    const leaf = await repo.create(
      input('Leaf', { parentCategoryId: mid.categoryId }),
    );
    expect(await repo.softDelete(mid.categoryId)).toBe(true);
    expect(await repo.softDelete(mid.categoryId)).toBe(false);
    expect(await repo.findById(mid.categoryId)).toBeNull();
    expect((await repo.findById(leaf.categoryId))?.parentCategoryId).toBe(
      root.categoryId,
    );
  });

  it('updates and lists in display order', async () => {
    const b = await repo.create(input('B', { displayOrder: 2 }));
    await repo.create(input('A', { displayOrder: 1 }));
    expect(await repo.update(999, input('X'))).toBeNull();
    await repo.update(b.categoryId, input('B', { displayOrder: 0 }));
    expect((await repo.findAll()).map((c) => c.name)).toEqual(['B', 'A']);
  });
});
