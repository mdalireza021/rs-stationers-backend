import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  type AnyColumn,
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
  couponRedemptionItems,
  couponRedemptions,
  type CouponRedemptionStatus,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import {
  catalogCategories,
  catalogProducts,
  catalogProductVariants,
} from '../../database/schema/product-catalog.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type {
  CouponListQueryDto,
  RedemptionListQueryDto,
} from './dto/admin-coupon.dto.js';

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

  /** The coupon's uses, newest first, with their order, customer and lines. */
  async redemptions(couponId: string, query: RedemptionListQueryDto) {
    const r = couponRedemptions;
    const where = and(
      eq(r.couponId, couponId),
      query.status && eq(r.status, query.status),
    );
    const rows = await this.db
      .select({
        redemption: r,
        orderNumber: orders.customOrderNumber,
        orderTotal: orders.orderTotal,
        first: customers.firstName,
        last: customers.lastName,
        email: customers.email,
      })
      .from(r)
      .innerJoin(orders, eq(orders.orderId, r.orderId))
      .innerJoin(customers, eq(customers.customerId, r.customerId))
      .where(where)
      .orderBy(desc(r.reservedAt), desc(r.id))
      .limit(query.pageSize)
      .offset(skipOf(query));
    const [{ totalCount }] = await this.db
      .select({ totalCount: count() })
      .from(r)
      .where(where);

    const i = couponRedemptionItems;
    const lines =
      rows.length === 0
        ? []
        : await this.db
            .select({
              redemptionId: i.redemptionId,
              lineNumber: i.lineNumber,
              productId: catalogProducts.code,
              variantId: catalogProductVariants.code,
              quantity: i.quantity,
              lineSubtotal: i.lineSubtotal,
              discountAmount: i.discountAmount,
            })
            .from(i)
            .innerJoin(catalogProducts, eq(catalogProducts.id, i.productId))
            .innerJoin(
              catalogProductVariants,
              eq(catalogProductVariants.id, i.variantId),
            )
            .where(
              inArray(
                i.redemptionId,
                rows.map((row) => row.redemption.id),
              ),
            )
            .orderBy(asc(i.lineNumber));

    return {
      totalCount,
      items: rows.map(({ redemption, first, last, email, ...order }) => ({
        ...order,
        redemption,
        customer: {
          id: redemption.customerId,
          name: fullName(first, last),
          email,
        },
        lines: lines
          .filter((line) => line.redemptionId === redemption.id)
          .map((line) => ({
            lineNumber: line.lineNumber,
            productId: line.productId,
            variantId: line.variantId,
            quantity: line.quantity,
            lineSubtotal: line.lineSubtotal,
            discountAmount: line.discountAmount,
          })),
      })),
    };
  }

  /** Counts and sums of the coupon's uses. */
  async statistics(couponId: string) {
    const r = couponRedemptions;
    const ofStatus = (status: CouponRedemptionStatus) =>
      sql<number>`count(*) filter (where ${r.status} = ${status})`.mapWith(
        Number,
      );
    const total = (column: AnyColumn, condition: SQL) =>
      sql<string>`coalesce(sum(${column}) filter (where ${condition}), 0)::numeric(14,2)::text`;
    const redeemed = sql`${r.status} = 'REDEEMED'`;
    const reserved = sql`${activeUse} and ${r.status} = 'RESERVED'`;
    const [row] = await this.db
      .select({
        reserved: ofStatus('RESERVED'),
        redeemed: ofStatus('REDEEMED'),
        released: ofStatus('RELEASED'),
        expired: ofStatus('EXPIRED'),
        usageCount: sql<number>`count(*) filter (where ${activeUse})`.mapWith(
          Number,
        ),
        customerCount:
          sql<number>`count(distinct ${r.customerId}) filter (where ${activeUse})`.mapWith(
            Number,
          ),
        redeemedDiscountTotal: total(r.discountAmount, redeemed),
        redeemedShippingDiscountTotal: total(
          r.shippingDiscountAmount,
          redeemed,
        ),
        reservedDiscountTotal: total(r.discountAmount, reserved),
        reservedShippingDiscountTotal: total(
          r.shippingDiscountAmount,
          reserved,
        ),
        lastRedeemedAt: sql<Date | null>`max(${r.redeemedAt})`.mapWith(
          r.redeemedAt,
        ),
      })
      .from(r)
      .where(eq(r.couponId, couponId));
    return row;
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
