import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rateLimits } from '../../database/schema/system.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { RateLimitStorage } from './rate-limit.storage.js';

const MINUTE = 60_000;

describe('RateLimitStorage', () => {
  let testDb: TestDatabase;
  let storage: RateLimitStorage;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    storage = new RateLimitStorage(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(rateLimits);
  });

  it('counts requests in a window and blocks past the limit', async () => {
    const hits: number[] = [];
    for (let i = 0; i < 3; i++) {
      hits.push(
        (await storage.increment('k', MINUTE, 3, 5 * MINUTE)).totalHits,
      );
    }
    expect(hits).toEqual([1, 2, 3]);
    const fourth = await storage.increment('k', MINUTE, 3, 5 * MINUTE);
    expect(fourth.isBlocked).toBe(true);
    expect(fourth.timeToBlockExpire).toBeGreaterThan(60);
  });

  it('does not count blocked requests', async () => {
    for (let i = 0; i < 4; i++)
      await storage.increment('k', MINUTE, 3, 5 * MINUTE);
    const again = await storage.increment('k', MINUTE, 3, 5 * MINUTE);
    expect(again).toMatchObject({ totalHits: 4, isBlocked: true });
  });

  it('keeps callers apart', async () => {
    await storage.increment('a', MINUTE, 1, MINUTE);
    await storage.increment('a', MINUTE, 1, MINUTE);
    expect((await storage.increment('b', MINUTE, 1, MINUTE)).isBlocked).toBe(
      false,
    );
  });

  it('starts a new window when the old one ended', async () => {
    await storage.increment('k', 1, 5, 0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await storage.increment('k', MINUTE, 5, 0)).totalHits).toBe(1);
  });

  it('blocks until the window ends when there is no block length', async () => {
    await storage.increment('k', MINUTE, 1, 0);
    const blocked = await storage.increment('k', MINUTE, 1, 0);
    expect(blocked.isBlocked).toBe(true);
    expect(blocked.timeToBlockExpire).toBeLessThanOrEqual(60);
  });

  it('counts every request of a burst exactly once', async () => {
    const records = await Promise.all(
      Array.from({ length: 10 }, () =>
        storage.increment('burst', MINUTE, 100, 0),
      ),
    );
    expect(records.map((r) => r.totalHits).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('deletes records whose window and block are over', async () => {
    await storage.increment('old', 1, 5, 0);
    await storage.increment('live', MINUTE, 5, 0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await storage.deleteExpired(new Date())).toBe(1);
  });
});
