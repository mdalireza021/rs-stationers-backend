import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { discounts } from '../../database/schema/discount.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { DiscountLimitation, type DiscountType } from './discount-type.js';
import type { Discount } from './schemas/discount.schema.js';

/** What an administrator sets on a discount. */
export type DiscountInput = Omit<
  Discount,
  'discountId' | 'usageCount' | 'createdAt' | 'updatedAt'
>;

/** Filters of the admin discount list. */
export interface DiscountQuery {
  discountType?: DiscountType;
  active?: boolean;
  /** Part of the name or the coupon code. */
  q?: string;
}

/** Another discount has the coupon code. */
export class DuplicateCouponCodeError extends Error {
  constructor(readonly couponCode: string) {
    super(`Coupon code ${couponCode} is taken`);
  }
}

/** Names the partial unique index on the coupon code. */
export const DISCOUNT_COUPON_CODE_UNIQUE = 'discounts_coupon_code_uq';

/** The array columns that restrict a discount to products, categories or brands. */
const TARGET_COLUMNS = {
  productIds: discounts.productIds,
  categoryIds: discounts.categoryIds,
  manufacturerIds: discounts.manufacturerIds,
} as const;

/** PostgreSQL access for discounts. */
@Injectable()
export class DiscountRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** The active discounts whose dates include `now`. */
  findCurrent(now: Date): Promise<Discount[]> {
    return this.db
      .select()
      .from(discounts)
      .where(
        and(
          eq(discounts.active, true),
          or(isNull(discounts.startDate), lte(discounts.startDate, now)),
          or(isNull(discounts.endDate), gte(discounts.endDate, now)),
        ),
      )
      .orderBy(discounts.discountId);
  }

  /** The discounts with these coupon codes, whatever their state. */
  async findByCouponCodes(couponCodes: readonly string[]): Promise<Discount[]> {
    if (couponCodes.length === 0) return [];
    return this.db
      .select()
      .from(discounts)
      .where(inArray(discounts.couponCode, [...couponCodes]));
  }

  /** The discounts with these ids; `executor` is a transaction, when inside one. */
  async findByIds(
    discountIds: readonly number[],
    executor: Database | Transaction = this.db,
  ): Promise<Discount[]> {
    if (discountIds.length === 0) return [];
    return executor
      .select()
      .from(discounts)
      .where(inArray(discounts.discountId, [...discountIds]));
  }

  async findById(discountId: number): Promise<Discount | null> {
    const [discount] = await this.db
      .select()
      .from(discounts)
      .where(eq(discounts.discountId, discountId));
    return discount ?? null;
  }

  /** A page of discounts for the admin list, newest first. */
  async findPage(
    query: DiscountQuery,
    page: PageRequest,
  ): Promise<Page<Discount>> {
    const filters: (SQL | undefined)[] = [];
    if (query.discountType !== undefined) {
      filters.push(eq(discounts.discountType, query.discountType));
    }
    if (query.active !== undefined) {
      filters.push(eq(discounts.active, query.active));
    }
    if (query.q) {
      const text = containsPattern(query.q);
      filters.push(
        or(ilike(discounts.name, text), ilike(discounts.couponCode, text)),
      );
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(discounts)
        .where(where)
        .orderBy(desc(discounts.discountId))
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(discounts).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /** @throws DuplicateCouponCodeError when another discount has the code. */
  async create(input: DiscountInput): Promise<Discount> {
    const discountId = await this.ids.next(ID_SEQUENCES.DISCOUNT);
    try {
      const [created] = await this.db
        .insert(discounts)
        .values({ ...input, discountId })
        .returning();
      return created;
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /**
   * Replaces the discount, keeping its usage count; null when there is no
   * such discount.
   * @throws DuplicateCouponCodeError when another discount has the code.
   */
  async update(
    discountId: number,
    input: DiscountInput,
  ): Promise<Discount | null> {
    try {
      const [updated] = await this.db
        .update(discounts)
        .set(input)
        .where(eq(discounts.discountId, discountId))
        .returning();
      return updated ?? null;
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /** Deletes the discount; false when there is no such discount. */
  async delete(discountId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(discounts)
      .where(eq(discounts.discountId, discountId))
      .returning({ id: discounts.discountId });
    return deleted.length > 0;
  }

  /**
   * Counts one more use of a limited discount, in the order's transaction:
   * false when it is gone, inactive, or (`NTimesOnly`) used up. Writing the
   * discount also makes concurrent orders using it take turns (the row is
   * locked until commit), so a per-customer count read in the same
   * transaction stays true.
   */
  async takeUse(discountId: number, tx: Transaction): Promise<boolean> {
    const updated = await tx
      .update(discounts)
      .set({ usageCount: sql`${discounts.usageCount} + 1` })
      .where(
        and(
          eq(discounts.discountId, discountId),
          eq(discounts.active, true),
          or(
            ne(discounts.discountLimitation, DiscountLimitation.NTimesOnly),
            lt(discounts.usageCount, discounts.limitationTimes),
          ),
        ),
      )
      .returning({ id: discounts.discountId });
    return updated.length > 0;
  }

  /**
   * Takes a deleted product, category or brand off every discount that is
   * limited to it.
   */
  async removeTarget(
    field: keyof typeof TARGET_COLUMNS,
    id: number,
  ): Promise<void> {
    const column = TARGET_COLUMNS[field];
    await this.db
      .update(discounts)
      .set({ [field]: sql`array_remove(${column}, ${id})` })
      .where(sql`${id} = any(${column})`);
  }

  /**
   * Gives back one use of each discount, e.g. for a cancelled order. With
   * `onlyIfLimited`, only to discounts that are limited now.
   */
  async giveBackUses(
    discountIds: readonly number[],
    tx: Transaction,
    { onlyIfLimited = false }: { onlyIfLimited?: boolean } = {},
  ): Promise<void> {
    if (discountIds.length === 0) return;
    await tx
      .update(discounts)
      .set({ usageCount: sql`${discounts.usageCount} - 1` })
      .where(
        and(
          inArray(discounts.discountId, [...discountIds]),
          onlyIfLimited
            ? ne(discounts.discountLimitation, DiscountLimitation.Unlimited)
            : undefined,
          gt(discounts.usageCount, 0),
        ),
      );
  }

  private duplicateOr(error: unknown, input: DiscountInput): unknown {
    return isDuplicateKeyOn(error, DISCOUNT_COUPON_CODE_UNIQUE) &&
      input.couponCode !== null
      ? new DuplicateCouponCodeError(input.couponCode)
      : error;
  }
}
