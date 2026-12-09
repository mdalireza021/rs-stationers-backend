import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { shippingRates } from '../../database/schema/shipping.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import {
  DuplicateShippingRateError,
  ShippingRateRepository,
} from './shipping-rate.repository.js';

describe('ShippingRateRepository', () => {
  let testDb: TestDatabase;
  let repo: ShippingRateRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new ShippingRateRepository(
      testDb.db,
      new IdSequenceService(testDb.db),
    );
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(shippingRates);
  });

  const rate = (
    districtId: number | null,
    cityId: number | null,
    amount = 50,
  ) => ({
    shippingMethodId: 1,
    districtId,
    cityId,
    rate: amount,
  });

  it('rejects a second rate for the same place, also when it is the default', async () => {
    await repo.create(rate(1, null));
    await expect(repo.create(rate(1, null))).rejects.toBeInstanceOf(
      DuplicateShippingRateError,
    );
    await repo.create(rate(null, null));
    await expect(repo.create(rate(null, null))).rejects.toBeInstanceOf(
      DuplicateShippingRateError,
    );
  });

  it('finds the city, district and default rates for an address', async () => {
    await repo.create(rate(1, 10));
    await repo.create(rate(1, null));
    await repo.create(rate(null, null));
    await repo.create(rate(2, null));
    expect(await repo.findForAddress([1], 1, 10)).toHaveLength(3);
    expect(await repo.findForAddress([1], 1, null)).toHaveLength(2);
    expect(await repo.findForAddress([], 1, null)).toEqual([]);
  });

  it('upserts district rates idempotently', async () => {
    await repo.upsertDistrictRates(1, [1, 2], 60);
    const again = await repo.upsertDistrictRates(1, [2, 3], 70);
    expect(again.map((r) => [r.districtId, r.rate])).toEqual([
      [2, 70],
      [3, 70],
    ]);
    const all = await repo.findPage({}, { pageNumber: 1, pageSize: 10 });
    expect(all.totalCount).toBe(3);
  });

  it('pages, counts and deletes', async () => {
    await repo.create(rate(1, 10));
    await repo.create(rate(1, 11));
    const last = await repo.create(rate(2, null));
    const page = await repo.findPage(
      { districtId: 1 },
      { pageNumber: 2, pageSize: 1 },
    );
    expect(page.totalCount).toBe(2);
    expect(page.items).toHaveLength(1);
    expect(await repo.countForPlace({ districtId: 1 })).toBe(2);
    expect(await repo.countForPlace({ cityId: 10 })).toBe(1);
    expect(await repo.deleteCityRates(1, [1])).toBe(2);
    expect(await repo.delete(last.shippingRateId)).toBe(true);
    expect(await repo.delete(last.shippingRateId)).toBe(false);
    expect(await repo.deleteByMethod(1)).toBe(0);
  });
});
