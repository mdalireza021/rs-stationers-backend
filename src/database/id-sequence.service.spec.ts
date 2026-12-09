import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IdSequenceService, ID_SEQUENCES } from './id-sequence.service.js';
import {
  createTestDatabase,
  type TestDatabase,
} from './testing/test-database.js';

describe('IdSequenceService', () => {
  let testDb: TestDatabase;
  let service: IdSequenceService;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    service = new IdSequenceService(testDb.db);
  });
  afterAll(() => testDb.close());

  it('counts up from 1 per sequence', async () => {
    expect(await service.next(ID_SEQUENCES.CUSTOMER)).toBe(1);
    expect(await service.next(ID_SEQUENCES.CUSTOMER)).toBe(2);
    expect(await service.next(ID_SEQUENCES.ORDER)).toBe(1);
  });

  it('reserves a block of consecutive ids', async () => {
    expect(await service.reserve(ID_SEQUENCES.PRODUCT, 3)).toEqual([1, 2, 3]);
    expect(await service.reserve(ID_SEQUENCES.PRODUCT, 2)).toEqual([4, 5]);
    expect(await service.reserve(ID_SEQUENCES.PRODUCT, 0)).toEqual([]);
  });

  it('never hands out the same id twice under concurrency', async () => {
    const ids = await Promise.all(
      Array.from({ length: 20 }, () => service.next(ID_SEQUENCES.TOPIC)),
    );
    expect(new Set(ids).size).toBe(20);
  });

  it('moves up with ensureAtLeast but never down', async () => {
    await service.ensureAtLeast(ID_SEQUENCES.CATEGORY, 50);
    expect(await service.next(ID_SEQUENCES.CATEGORY)).toBe(51);
    await service.ensureAtLeast(ID_SEQUENCES.CATEGORY, 10);
    expect(await service.next(ID_SEQUENCES.CATEGORY)).toBe(52);
  });
});
