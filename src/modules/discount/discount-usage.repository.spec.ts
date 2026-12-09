import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { discountUsageHistory } from '../../database/schema/discount.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';

const usage = (
  discountId: number,
  orderId: number,
  customerId: number | null,
  createdAt: Date,
) => ({
  discountId,
  orderId,
  customOrderNumber: `RS-${orderId}`,
  customerId,
  amount: 10,
  counted: true,
  createdAt,
});

describe('DiscountUsageRepository', () => {
  let testDb: TestDatabase;
  let repo: DiscountUsageRepository;
  const tx = () => testDb.db as never;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new DiscountUsageRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(discountUsageHistory);
  });

  it('counts uses per customer and per discount', async () => {
    const t = new Date();
    await repo.create(
      [
        usage(1, 10, 5, t),
        usage(1, 11, 5, t),
        usage(1, 12, 6, t),
        usage(2, 13, 5, t),
      ],
      tx(),
    );
    expect(await repo.countByCustomer([1, 2], 5)).toEqual(
      new Map([
        [1, 2],
        [2, 1],
      ]),
    );
    expect(await repo.countByDiscount([1])).toEqual(new Map([[1, 3]]));
    expect((await repo.countByDiscount([])).size).toBe(0);
    expect((await repo.countByCustomer([], 5)).size).toBe(0);
  });

  it('refuses the same order using a discount twice', async () => {
    await repo.create([usage(1, 10, 5, new Date())], tx());
    await expect(
      repo.create([usage(1, 10, 5, new Date())], tx()),
    ).rejects.toBeTruthy();
  });

  it("deletes and returns an order's uses, and pages newest first", async () => {
    await repo.create(
      [
        usage(1, 10, 5, new Date('2026-01-01')),
        usage(1, 11, 5, new Date('2026-02-01')),
        usage(2, 10, 5, new Date('2026-01-01')),
      ],
      tx(),
    );
    const page = await repo.findPage(1, { pageNumber: 1, pageSize: 1 });
    expect(page.totalCount).toBe(2);
    expect(page.items[0].orderId).toBe(11);
    const removed = await repo.deleteByOrder(10, tx());
    expect(removed.map((u) => u.discountId).sort()).toEqual([1, 2]);
    expect(await repo.deleteByOrder(10, tx())).toEqual([]);
  });
});
