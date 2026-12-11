import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  couponRedemptions,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import {
  catalogCategories,
  catalogProducts,
} from '../../database/schema/product-catalog.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CouponListQueryDto } from './dto/admin-coupon.dto.js';

type Executor = Database | Transaction;
type CouponRow = typeof coupons.$inferSelect;
export type NewCouponRow = typeof coupons.$inferInsert;

export interface Target {
  id: number;
  /** The row id the coupon's list refers to. */
  rowId: string | number;
  name: string;
  email?: string | null;
}

export interface CouponTargets {
  products: Target[];
  categories: Target[];
  customers: Target[];
}

/** Uses counted against the limits, as the trigger of migration `0018` does. */
export const activeUse = sql`(${couponRedemptions.status} = 'REDEEMED' or (${couponRedemptions.status} = 'RESERVED' and (${couponRedemptions.expiresAt} is null or ${couponRedemptions.expiresAt} > now())))`;

const usageCount =
  sql<number>`(select count(*) from ${couponRedemptions} where ${couponRedemptions.couponId} = ${coupons}.id and ${activeUse})`.mapWith(
    Number,
  );

const fullName = (first: string | null, last: string | null): string =>
  [first, last].filter(Boolean).join(' ');

/** Reads and writes coupons for the admin API. */
@Injectable()
export class CouponAdminRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findPage(
    query: CouponListQueryDto,
    now: Date,
  ): Promise<{
    items: (CouponRow & { usageCount: number })[];
    totalCount: number;
  }> {
    const { status, discountType, applicabilityScope, validity, search } =
      query;
    const conditions: (SQL | undefined)[] = [
      status === 'ARCHIVED' ? undefined : isNull(coupons.deletedAt),
      status && eq(coupons.status, status),
      discountType && eq(coupons.discountType, discountType),
      applicabilityScope && eq(coupons.applicabilityScope, applicabilityScope),
    ];
    if (search) {
      const pattern = containsPattern(search);
      conditions.push(
        or(ilike(coupons.code, pattern), ilike(coupons.name, pattern)),
      );
    }
    if (validity === 'UPCOMING') conditions.push(gt(coupons.startsAt, now));
    if (validity === 'EXPIRED') conditions.push(lte(coupons.expiresAt, now));
    if (validity === 'CURRENT') {
      conditions.push(
        or(isNull(coupons.startsAt), lte(coupons.startsAt, now)),
        or(isNull(coupons.expiresAt), gt(coupons.expiresAt, now)),
      );
    }
    const where = and(...conditions);
    const column = {
      createdAt: coupons.createdAt,
      code: coupons.normalizedCode,
      name: coupons.name,
      startsAt: coupons.startsAt,
      expiresAt: coupons.expiresAt,
      usageCount,
    }[query.sortBy ?? 'createdAt'];
    const direction = query.sortOrder === 'asc' ? asc : desc;

    const items = await this.db
      .select({ coupon: coupons, usageCount })
      .from(coupons)
      .where(where)
      .orderBy(direction(column), direction(coupons.id))
      .limit(query.pageSize)
      .offset(skipOf(query));
    const [{ totalCount }] = await this.db
      .select({ totalCount: count() })
      .from(coupons)
      .where(where);
    return {
      items: items.map((row) => ({
        ...row.coupon,
        usageCount: row.usageCount,
      })),
      totalCount,
    };
  }

  async findById(
    id: string,
  ): Promise<(CouponRow & { usageCount: number }) | null> {
    const [row] = await this.db
      .select({ coupon: coupons, usageCount })
      .from(coupons)
      .where(eq(coupons.id, id));
    return row ? { ...row.coupon, usageCount: row.usageCount } : null;
  }

  /** The coupon, locked until commit; orders reserving it queue behind. */
  async lock(id: string, tx: Transaction): Promise<CouponRow | null> {
    const [row] = await tx
      .select()
      .from(coupons)
      .where(eq(coupons.id, id))
      .for('no key update');
    return row ?? null;
  }

  async hasRedemption(id: string, tx: Transaction): Promise<boolean> {
    const rows = await tx
      .select({ id: couponRedemptions.id })
      .from(couponRedemptions)
      .where(eq(couponRedemptions.couponId, id))
      .limit(1);
    return rows.length > 0;
  }

  /** What the coupon's lists name, deleted ones included. */
  async targets(
    couponId: string,
    executor: Executor = this.db,
  ): Promise<CouponTargets> {
    const products = await executor
      .select({
        id: catalogProducts.code,
        rowId: catalogProducts.id,
        name: catalogProducts.name,
      })
      .from(couponProducts)
      .innerJoin(
        catalogProducts,
        eq(catalogProducts.id, couponProducts.productId),
      )
      .where(eq(couponProducts.couponId, couponId))
      .orderBy(asc(catalogProducts.code));
    const categories = await executor
      .select({
        id: catalogCategories.code,
        rowId: catalogCategories.id,
        name: catalogCategories.name,
      })
      .from(couponCategories)
      .innerJoin(
        catalogCategories,
        eq(catalogCategories.id, couponCategories.categoryId),
      )
      .where(eq(couponCategories.couponId, couponId))
      .orderBy(asc(catalogCategories.code));
    const people = await executor
      .select({
        id: customers.customerId,
        first: customers.firstName,
        last: customers.lastName,
        email: customers.email,
      })
      .from(couponCustomers)
      .innerJoin(
        customers,
        eq(customers.customerId, couponCustomers.customerId),
      )
      .where(eq(couponCustomers.couponId, couponId))
      .orderBy(asc(customers.customerId));
    return {
      products,
      categories,
      customers: people.map(({ id, first, last, email }) => ({
        id,
        rowId: id,
        name: fullName(first, last),
        email,
      })),
    };
  }

  /** Row ids by public id, of those that exist and are not deleted. */
  async productRowIds(
    codes: number[],
    tx: Transaction,
  ): Promise<Map<number, string>> {
    if (codes.length === 0) return new Map();
    const rows = await tx
      .select({ id: catalogProducts.id, code: catalogProducts.code })
      .from(catalogProducts)
      .where(
        and(
          inArray(catalogProducts.code, codes),
          isNull(catalogProducts.deletedAt),
        ),
      );
    return new Map(rows.map((row) => [row.code, row.id]));
  }

  async categoryRowIds(
    codes: number[],
    tx: Transaction,
  ): Promise<Map<number, string>> {
    if (codes.length === 0) return new Map();
    const rows = await tx
      .select({ id: catalogCategories.id, code: catalogCategories.code })
      .from(catalogCategories)
      .where(
        and(
          inArray(catalogCategories.code, codes),
          isNull(catalogCategories.deletedAt),
        ),
      );
    return new Map(rows.map((row) => [row.code, row.id]));
  }

  async customerIds(ids: number[], tx: Transaction): Promise<Set<number>> {
    if (ids.length === 0) return new Set();
    const rows = await tx
      .select({ id: customers.customerId })
      .from(customers)
      .where(
        and(inArray(customers.customerId, ids), eq(customers.deleted, false)),
      );
    return new Set(rows.map((row) => row.id));
  }

  async insert(row: NewCouponRow, tx: Transaction): Promise<string> {
    const [{ id }] = await tx
      .insert(coupons)
      .values(row)
      .returning({ id: coupons.id });
    return id;
  }

  async update(
    id: string,
    change: Partial<NewCouponRow>,
    executor: Executor,
  ): Promise<void> {
    await executor.update(coupons).set(change).where(eq(coupons.id, id));
  }

  /** Replaces the coupon's three lists. */
  async replaceTargets(
    couponId: string,
    lists: {
      productIds: string[];
      categoryIds: string[];
      customerIds: number[];
    },
    tx: Transaction,
  ): Promise<void> {
    await tx
      .delete(couponProducts)
      .where(eq(couponProducts.couponId, couponId));
    await tx
      .delete(couponCategories)
      .where(eq(couponCategories.couponId, couponId));
    await tx
      .delete(couponCustomers)
      .where(eq(couponCustomers.couponId, couponId));
    if (lists.productIds.length > 0) {
      await tx
        .insert(couponProducts)
        .values(lists.productIds.map((productId) => ({ couponId, productId })));
    }
    if (lists.categoryIds.length > 0) {
      await tx
        .insert(couponCategories)
        .values(
          lists.categoryIds.map((categoryId) => ({ couponId, categoryId })),
        );
    }
    if (lists.customerIds.length > 0) {
      await tx
        .insert(couponCustomers)
        .values(
          lists.customerIds.map((customerId) => ({ couponId, customerId })),
        );
    }
  }
}
