import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cartStates } from '../../database/schema/cart.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import type { CartOwner } from '../shopping-cart/cart-owner.js';
import {
  CartStateRepository,
  CouponCodeAdded,
} from './cart-state.repository.js';

const customer: CartOwner = { key: 'c:1', customerId: 1, deviceId: null };
const guest: CartOwner = { key: 'g:d1', customerId: null, deviceId: 'd1' };
const now = new Date('2026-06-01T00:00:00Z');

describe('CartStateRepository', () => {
  let testDb: TestDatabase;
  let repo: CartStateRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new CartStateRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(cartStates);
  });

  it('adds codes in order, ignores repeats and stops at the maximum', async () => {
    expect(await repo.addCouponCode(customer, 'A', 2, now)).toBe(
      CouponCodeAdded.Added,
    );
    expect(await repo.addCouponCode(customer, 'A', 2, now)).toBe(
      CouponCodeAdded.AlreadyApplied,
    );
    expect(await repo.addCouponCode(customer, 'B', 2, now)).toBe(
      CouponCodeAdded.Added,
    );
    expect(await repo.addCouponCode(customer, 'C', 2, now)).toBe(
      CouponCodeAdded.Full,
    );
    expect(await repo.couponCodes(customer)).toEqual(['A', 'B']);
  });

  it('never exceeds the maximum under concurrency', async () => {
    const results = await Promise.all(
      ['A', 'B', 'C', 'D', 'E'].map((code) =>
        repo.addCouponCode(customer, code, 2, now),
      ),
    );
    expect(results.filter((r) => r === CouponCodeAdded.Added)).toHaveLength(2);
    expect(await repo.couponCodes(customer)).toHaveLength(2);
  });

  it('removes and clears codes', async () => {
    await repo.addCouponCode(customer, 'A', 3, now);
    await repo.addCouponCode(customer, 'B', 3, now);
    expect(await repo.removeCouponCode(customer, 'A', now)).toBe(true);
    expect(await repo.removeCouponCode(customer, 'A', now)).toBe(false);
    await repo.clearCouponCodes(customer);
    expect(await repo.couponCodes(customer)).toEqual([]);
  });

  it('deletes stale guest states only, and a state by owner', async () => {
    await repo.addCouponCode(guest, 'A', 2, new Date('2026-01-01T00:00:00Z'));
    await repo.addCouponCode(
      customer,
      'A',
      2,
      new Date('2026-01-01T00:00:00Z'),
    );
    expect(
      await repo.deleteGuestStatesBefore(new Date('2026-03-01T00:00:00Z')),
    ).toBe(1);
    expect(await repo.couponCodes(customer)).toEqual(['A']);
    await repo.deleteByOwner(customer);
    expect(await repo.couponCodes(customer)).toEqual([]);
  });
});
