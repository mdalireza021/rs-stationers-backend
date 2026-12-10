import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { catalogVariantPrices as prices } from '../../database/schema/product-catalog.js';
import type { Executor } from '../attributes/attribute.repository.js';

export type PriceRow = typeof prices.$inferSelect;
export type PriceValues = Omit<
  typeof prices.$inferInsert,
  'variantId' | 'createdAt' | 'updatedAt'
>;
export type PublicPriceRow = Omit<
  PriceRow,
  'costPrice' | 'createdAt' | 'updatedAt'
>;

/** The prices of variants, one row each. */
@Injectable()
export class PricingRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Everything, the cost included. For administrators only. */
  async find(
    variantIds: readonly string[],
    executor: Executor = this.db,
  ): Promise<Map<string, PriceRow>> {
    if (variantIds.length === 0) return new Map();
    const rows = await executor
      .select()
      .from(prices)
      .where(inArray(prices.variantId, [...variantIds]));
    return new Map(rows.map((row) => [row.variantId, row]));
  }

  /** What may be shown to anyone: the cost is not even read. */
  async findPublic(variantIds: readonly string[]): Promise<PublicPriceRow[]> {
    if (variantIds.length === 0) return [];
    return this.db
      .select({
        variantId: prices.variantId,
        regularPrice: prices.regularPrice,
        salePrice: prices.salePrice,
        currency: prices.currency,
        saleStartAt: prices.saleStartAt,
        saleEndAt: prices.saleEndAt,
      })
      .from(prices)
      .where(inArray(prices.variantId, [...variantIds]));
  }

  async save(
    variantId: string,
    values: PriceValues,
    executor: Executor,
  ): Promise<void> {
    await executor
      .insert(prices)
      .values({ ...values, variantId })
      .onConflictDoUpdate({
        target: prices.variantId,
        set: { ...values, updatedAt: sql`now()` },
      });
  }

  async delete(variantId: string, executor: Executor): Promise<void> {
    await executor.delete(prices).where(eq(prices.variantId, variantId));
  }
}
