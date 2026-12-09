import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { discountUsageHistory } from '../../database/schema/discount.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { DiscountUsage } from './schemas/discount-usage.schema.js';

const USAGE_COLUMNS = {
  discountId: discountUsageHistory.discountId,
  orderId: discountUsageHistory.orderId,
  customOrderNumber: discountUsageHistory.customOrderNumber,
  customerId: discountUsageHistory.customerId,
  amount: discountUsageHistory.amount,
  counted: discountUsageHistory.counted,
  createdAt: discountUsageHistory.createdAt,
};

/** PostgreSQL access for the discount usage history. */
@Injectable()
export class DiscountUsageRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** How often the customer used each of these discounts. */
  async countByCustomer(
    discountIds: readonly number[],
    customerId: number,
    executor: Database | Transaction = this.db,
  ): Promise<Map<number, number>> {
    if (discountIds.length === 0) return new Map();
    return this.countBy(
      and(
        inArray(discountUsageHistory.discountId, [...discountIds]),
        eq(discountUsageHistory.customerId, customerId),
      ),
      executor,
    );
  }

  /** How often each of these discounts was used, by all customers. */
  async countByDiscount(
    discountIds: readonly number[],
  ): Promise<Map<number, number>> {
    if (discountIds.length === 0) return new Map();
    return this.countBy(
      inArray(discountUsageHistory.discountId, [...discountIds]),
      this.db,
    );
  }

  async create(
    usages: readonly DiscountUsage[],
    tx: Transaction,
  ): Promise<void> {
    if (usages.length === 0) return;
    await tx.insert(discountUsageHistory).values([...usages]);
  }

  /** Deletes the order's uses and returns them. */
  async deleteByOrder(
    orderId: number,
    tx: Transaction,
  ): Promise<DiscountUsage[]> {
    return tx
      .delete(discountUsageHistory)
      .where(eq(discountUsageHistory.orderId, orderId))
      .returning(USAGE_COLUMNS);
  }

  /** A page of a discount's uses, newest first. */
  async findPage(
    discountId: number,
    page: PageRequest,
  ): Promise<Page<DiscountUsage>> {
    const where = eq(discountUsageHistory.discountId, discountId);
    const [items, [total]] = await Promise.all([
      this.db
        .select(USAGE_COLUMNS)
        .from(discountUsageHistory)
        .where(where)
        .orderBy(
          desc(discountUsageHistory.createdAt),
          desc(discountUsageHistory.orderId),
        )
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db
        .select({ value: count() })
        .from(discountUsageHistory)
        .where(where),
    ]);
    return { items, totalCount: total.value };
  }

  private async countBy(
    where: ReturnType<typeof and>,
    executor: Database | Transaction,
  ): Promise<Map<number, number>> {
    const rows = await executor
      .select({
        discountId: discountUsageHistory.discountId,
        value: count(),
      })
      .from(discountUsageHistory)
      .where(where)
      .groupBy(discountUsageHistory.discountId);
    return new Map(rows.map((row) => [row.discountId, row.value]));
  }
}
