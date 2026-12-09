import { Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IdSequenceService } from '../database/id-sequence.service.js';
import {
  categories,
  manufacturers,
  productCombinations,
  products,
} from '../database/schema/catalog.js';
import { discounts } from '../database/schema/discount.js';
import { shippingMethods, shippingRates } from '../database/schema/shipping.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../database/testing/test-database.js';
import { ProductRepository } from '../modules/catalog/product.repository.js';
import { applySeed } from './seed-products.js';

describe('applySeed', () => {
  let testDb: TestDatabase;
  const logger = new Logger('test');

  beforeAll(async () => {
    testDb = await createTestDatabase();
    logger.log = () => undefined;
  });
  afterAll(() => testDb.close());

  it('loads the sample store, and can run again without duplicating or resetting counts', async () => {
    const { db } = testDb;
    const ids = new IdSequenceService(db);
    await applySeed(db, ids, logger);

    expect((await db.select().from(categories)).length).toBe(4);
    expect((await db.select().from(manufacturers)).length).toBe(2);
    expect(
      (await db.select().from(products)).map((p) => p.productId).sort(),
    ).toEqual([1001, 1002, 1003]);
    expect((await db.select().from(shippingMethods)).length).toBe(2);
    expect((await db.select().from(shippingRates)).length).toBe(3);
    expect((await db.select().from(discounts)).length).toBe(3);
    const sneaker = await new ProductRepository(db, ids).findById(1001);
    expect(sneaker?.combinations.length).toBeGreaterThan(0);
    expect(sneaker?.combinations.every((c) => c.attributesKey.length > 0)).toBe(
      true,
    );

    // The store runs: a discount is used, a combination sold, a new id handed out.
    await db
      .update(discounts)
      .set({ usageCount: 7 })
      .where(eq(discounts.discountId, 1));
    await db
      .update(productCombinations)
      .set({ stockQuantity: 1 })
      .where(eq(productCombinations.productId, 1001));
    expect(await ids.next('productId')).toBeGreaterThan(1003);

    await applySeed(db, ids, logger);
    expect((await db.select().from(products)).length).toBe(3);
    expect((await db.select().from(shippingRates)).length).toBe(3);
    expect(
      (await db.select().from(discounts).where(eq(discounts.discountId, 1)))[0]
        .usageCount,
    ).toBe(7);
    // The seed's own stock is written back (a seed is for an empty store).
    const again = await new ProductRepository(db, ids).findById(1001);
    expect(again?.combinations.some((c) => c.stockQuantity > 1)).toBe(true);
  });
});
