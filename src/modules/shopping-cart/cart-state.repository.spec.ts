import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cartStates } from '../../database/schema/cart.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { CartStateRepository } from './cart-state.repository.js';

const old = new Date('2026-01-01T00:00:00Z');

describe('CartStateRepository', () => {
  let testDb: TestDatabase;
  let repo: CartStateRepository;
  const keys = async () =>
    (await testDb.db.select().from(cartStates)).map((s) => s.ownerKey).sort();

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new CartStateRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(cartStates);
    await testDb.db.insert(cartStates).values([
      { ownerKey: 'g:d1', deviceId: 'd1', expiresAt: old },
      { ownerKey: 'c:1', customerId: 1, expiresAt: old },
    ]);
  });

  it('deletes stale guest states only', async () => {
    expect(
      await repo.deleteGuestStatesBefore(new Date('2026-03-01T00:00:00Z')),
    ).toBe(1);
    expect(await keys()).toEqual(['c:1']);
  });

  it('deletes a state by its owner', async () => {
    await repo.deleteByOwner({
      key: 'c:1',
      customerId: 1,
      deviceId: null,
    });
    expect(await keys()).toEqual(['g:d1']);
  });
});
