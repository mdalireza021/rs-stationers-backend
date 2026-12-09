import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { without } from '../../../test/fixtures/catalog.fixtures.js';
import { discountOf } from '../../../test/fixtures/discount.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { discounts } from '../../database/schema/discount.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { DiscountLimitation, DiscountType } from './discount-type.js';
import {
  DiscountRepository,
  DuplicateCouponCodeError,
  type DiscountInput,
} from './discount.repository.js';

function input(extra: Partial<DiscountInput> = {}): DiscountInput {
  const rest = without(
    discountOf({}),
    'discountId',
    'usageCount',
    'createdAt',
    'updatedAt',
  );
  return { ...rest, ...extra };
}

describe('DiscountRepository', () => {
  let testDb: TestDatabase;
  let repo: DiscountRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new DiscountRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(discounts);
  });

  it('rejects a duplicate coupon code but allows many without one', async () => {
    await repo.create(input({ couponCode: 'SAVE', requiresCouponCode: true }));
    await expect(
      repo.create(input({ couponCode: 'SAVE' })),
    ).rejects.toBeInstanceOf(DuplicateCouponCodeError);
    await repo.create(input({ couponCode: null }));
    await expect(
      repo.create(input({ couponCode: null })),
    ).resolves.toBeTruthy();
  });

  it('finds the discounts that are current at a time', async () => {
    const now = new Date('2026-06-01T00:00:00Z');
    await repo.create(input({ name: 'open' }));
    await repo.create(
      input({ name: 'started', startDate: new Date('2026-05-01T00:00:00Z') }),
    );
    await repo.create(
      input({ name: 'future', startDate: new Date('2026-07-01T00:00:00Z') }),
    );
    await repo.create(
      input({ name: 'ended', endDate: new Date('2026-05-01T00:00:00Z') }),
    );
    await repo.create(input({ name: 'off', active: false }));
    expect((await repo.findCurrent(now)).map((d) => d.name)).toEqual([
      'open',
      'started',
    ]);
  });

  it('finds by coupon codes and ids, and pages with a text filter', async () => {
    const a = await repo.create(input({ name: 'Eid sale', couponCode: 'EID' }));
    await repo.create(
      input({ name: 'Other', discountType: DiscountType.AssignedToShipping }),
    );
    expect(await repo.findByCouponCodes(['EID'])).toHaveLength(1);
    expect(await repo.findByCouponCodes([])).toEqual([]);
    expect(await repo.findByIds([a.discountId])).toHaveLength(1);
    const page = await repo.findPage(
      { q: 'eid' },
      { pageNumber: 1, pageSize: 5 },
    );
    expect(page.totalCount).toBe(1);
    const shipping = await repo.findPage(
      { discountType: DiscountType.AssignedToShipping },
      { pageNumber: 1, pageSize: 5 },
    );
    expect(shipping.items.map((d) => d.name)).toEqual(['Other']);
  });

  it('takes uses until an NTimesOnly discount is used up, in a transaction', async () => {
    const d = await repo.create(
      input({
        discountLimitation: DiscountLimitation.NTimesOnly,
        limitationTimes: 2,
      }),
    );
    const take = () =>
      testDb.db.transaction((tx) => repo.takeUse(d.discountId, tx as never));
    expect(await take()).toBe(true);
    expect(await take()).toBe(true);
    expect(await take()).toBe(false);
    expect((await repo.findById(d.discountId))?.usageCount).toBe(2);
    await testDb.db.transaction((tx) =>
      repo.giveBackUses([d.discountId], tx as never),
    );
    expect((await repo.findById(d.discountId))?.usageCount).toBe(1);
  });

  it('never takes more uses than allowed under concurrency', async () => {
    const d = await repo.create(
      input({
        discountLimitation: DiscountLimitation.NTimesOnly,
        limitationTimes: 3,
      }),
    );
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        testDb.db.transaction((tx) => repo.takeUse(d.discountId, tx as never)),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
  });

  it('removes a deleted target from the discounts limited to it', async () => {
    const d = await repo.create(input({ productIds: [1, 2, 3] }));
    await repo.create(input({ productIds: [9] }));
    await repo.removeTarget('productIds', 2);
    expect((await repo.findById(d.discountId))?.productIds).toEqual([1, 3]);
  });

  it('updates keeping the usage count; deletes', async () => {
    const d = await repo.create(input({ name: 'a' }));
    expect((await repo.update(d.discountId, input({ name: 'b' })))?.name).toBe(
      'b',
    );
    expect(await repo.update(999, input())).toBeNull();
    expect(await repo.delete(d.discountId)).toBe(true);
    expect(await repo.delete(d.discountId)).toBe(false);
  });
});
