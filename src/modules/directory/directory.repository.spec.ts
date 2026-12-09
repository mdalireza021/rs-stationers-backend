import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { cities, districts } from '../../database/schema/directory.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import {
  DirectoryRepository,
  DuplicatePlaceNameError,
} from './directory.repository.js';

const place = (name: string, extra = {}) => ({
  name,
  published: true,
  displayOrder: 0,
  ...extra,
});

describe('DirectoryRepository', () => {
  let testDb: TestDatabase;
  let repo: DirectoryRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new DirectoryRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(cities);
    await testDb.db.delete(districts);
  });

  it('rejects district names that differ only by case, per district for cities', async () => {
    const dhaka = await repo.createDistrict(place('Dhaka'));
    await expect(repo.createDistrict(place('DHAKA'))).rejects.toBeInstanceOf(
      DuplicatePlaceNameError,
    );
    const other = await repo.createDistrict(place('Khulna'));
    await repo.createCity(dhaka.districtId, place('Savar'));
    await expect(
      repo.createCity(dhaka.districtId, place('savar')),
    ).rejects.toBeInstanceOf(DuplicatePlaceNameError);
    await expect(
      repo.createCity(other.districtId, place('Savar')),
    ).resolves.toBeTruthy();
  });

  it('serves only published places to the storefront reads, ordered', async () => {
    const a = await repo.createDistrict(place('B', { displayOrder: 1 }));
    await repo.createDistrict(place('A', { displayOrder: 2 }));
    await repo.createDistrict(place('Hidden', { published: false }));
    expect((await repo.findPublishedDistricts()).map((d) => d.name)).toEqual([
      'B',
      'A',
    ]);
    expect(await repo.findPublishedDistrict(a.districtId)).toBeTruthy();
    const c1 = await repo.createCity(a.districtId, place('X'));
    await repo.createCity(a.districtId, place('Y', { published: false }));
    expect(
      (await repo.findPublishedCities(a.districtId)).map((c) => c.name),
    ).toEqual(['X']);
    expect(await repo.findPublishedCitiesByIds([c1.cityId])).toHaveLength(1);
    expect(await repo.findPublishedCitiesByIds([])).toEqual([]);
  });

  it('pages districts with a text filter and counts cities', async () => {
    const d = await repo.createDistrict(place('Chattogram'));
    await repo.createDistrict(place('Dhaka'));
    await repo.createCity(d.districtId, place('P'));
    await repo.createCity(d.districtId, place('Q', { published: false }));
    const page = await repo.findDistrictPage(
      { text: 'CHAT' },
      { pageNumber: 1, pageSize: 5 },
    );
    expect(page.totalCount).toBe(1);
    expect(
      (await repo.countCitiesByDistrict([d.districtId])).get(d.districtId),
    ).toBe(2);
    expect((await repo.countCitiesByDistrict([])).size).toBe(0);
  });

  it('deletes only unpublished places and imports within a transaction', async () => {
    const live = await repo.createDistrict(place('Live'));
    const draft = await repo.createDistrict(
      place('Draft', { published: false }),
    );
    expect(await repo.deleteUnpublishedDistrict(live.districtId)).toBe(false);
    expect(await repo.deleteUnpublishedDistrict(draft.districtId)).toBe(true);

    await expect(
      testDb.db.transaction((tx) =>
        repo.insertPlaces(
          [{ districtId: 90, name: 'Imp', published: true, displayOrder: 0 }],
          [
            {
              cityId: 91,
              districtId: 90,
              name: 'C',
              published: true,
              displayOrder: 0,
            },
          ],
          tx,
        ),
      ),
    ).resolves.toBeUndefined();
    await expect(
      testDb.db.transaction((tx) =>
        repo.insertPlaces(
          [{ districtId: 92, name: 'imp', published: true, displayOrder: 0 }],
          [],
          tx,
        ),
      ),
    ).rejects.toBeInstanceOf(DuplicatePlaceNameError);
    expect(await repo.findDistrict(92)).toBeNull();
  });
});
