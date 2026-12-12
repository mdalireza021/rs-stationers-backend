import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  couponRedemptions,
  coupons,
} from '../../database/schema/coupon.js';
import { orders } from '../../database/schema/order.js';
import { catalogProducts } from '../../database/schema/product-catalog.js';
import { OrderStatus } from '../order/order-status.js';

export type Coupon = typeof coupons.$inferSelect;

const MAX_AVAILABLE = 50;

/** How often a coupon is in use, in all and by one customer. */
export interface CouponUses {
  total: number;
  customer: number;
}

/** Reads what deciding on a coupon needs; writes nothing. */
@Injectable()
export class CouponRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async findByNormalizedCode(code: string): Promise<Coupon | null> {
    const [coupon] = await this.db
      .select()
      .from(coupons)
      .where(eq(coupons.normalizedCode, code));
    return coupon ?? null;
  }

  /**
   * Whether the customer is on the coupon's customer list; null when it has
   * none, so anyone may use it.
   */
  async isListedCustomer(
    couponId: string,
    customerId: number,
  ): Promise<boolean | null> {
    const [row] = await this.db
      .select({
        listed: sql<number>`count(*)`.mapWith(Number),
        own: sql<number>`count(*) filter (where ${couponCustomers.customerId} = ${customerId})`.mapWith(
          Number,
        ),
      })
      .from(couponCustomers)
      .where(eq(couponCustomers.couponId, couponId));
    return row.listed === 0 ? null : row.own > 0;
  }

  /** Whether the customer has an order that was not cancelled. */
  async hasOrder(customerId: number): Promise<boolean> {
    const rows = await this.db
      .select({ id: orders.orderId })
      .from(orders)
      .where(
        and(
          eq(orders.customerId, customerId),
          ne(orders.orderStatus, OrderStatus.Cancelled),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  /**
   * The uses that count against the limits: redeemed, or reserved and not
   * lapsed. Keep as the trigger of migration `0018` counts them.
   */
  async uses(
    couponId: string,
    customerId: number,
    at: Date,
  ): Promise<CouponUses> {
    const r = couponRedemptions;
    const [row] = await this.db
      .select({
        total: sql<number>`count(*)`.mapWith(Number),
        customer:
          sql<number>`count(*) filter (where ${r.customerId} = ${customerId})`.mapWith(
            Number,
          ),
      })
      .from(r)
      .where(
        and(
          eq(r.couponId, couponId),
          sql`(${r.status} = 'REDEEMED' or (${r.status} = 'RESERVED' and (${r.expiresAt} is null or ${r.expiresAt} > ${at.toISOString()})))`,
        ),
      );
    return row;
  }

  /**
   * The public coupons the customer could use at `now`: running, open to
   * them, with uses left. Soonest ending first.
   */
  async available(customerId: number, now: Date): Promise<Coupon[]> {
    const r = couponRedemptions;
    const at = now.toISOString();
    const uses = (own: boolean) =>
      sql`(select count(*) from ${r} where ${r.couponId} = ${coupons}.id ${
        own ? sql`and ${r.customerId} = ${customerId}` : sql``
      } and (${r.status} = 'REDEEMED' or (${r.status} = 'RESERVED' and (${r.expiresAt} is null or ${r.expiresAt} > ${at}))))`;
    const listed = (own: boolean) =>
      sql`exists (select 1 from ${couponCustomers} where ${couponCustomers.couponId} = ${coupons}.id ${
        own ? sql`and ${couponCustomers.customerId} = ${customerId}` : sql``
      })`;
    const ordered = sql`exists (select 1 from ${orders} where ${orders.customerId} = ${customerId} and ${orders.orderStatus} <> ${OrderStatus.Cancelled})`;
    return this.db
      .select()
      .from(coupons)
      .where(
        and(
          eq(coupons.isPublic, true),
          eq(coupons.status, 'ACTIVE'),
          isNull(coupons.deletedAt),
          eq(coupons.currency, 'BDT'),
          or(isNull(coupons.startsAt), lte(coupons.startsAt, now)),
          or(isNull(coupons.expiresAt), gt(coupons.expiresAt, now)),
          sql`(not ${listed(false)} or ${listed(true)})`,
          sql`(not ${coupons.firstOrderOnly} or not ${ordered})`,
          sql`(${coupons.totalUsageLimit} is null or ${uses(false)} < ${coupons.totalUsageLimit})`,
          sql`(${coupons.perCustomerUsageLimit} is null or ${uses(true)} < ${coupons.perCustomerUsageLimit})`,
        ),
      )
      .orderBy(
        sql`${coupons.expiresAt} asc nulls last`,
        desc(coupons.createdAt),
      )
      .limit(MAX_AVAILABLE);
  }

  /** The row ids of products, by their public ids. */
  async productRowIds(codes: readonly number[]): Promise<Map<number, string>> {
    if (codes.length === 0) return new Map();
    const rows = await this.db
      .select({ id: catalogProducts.id, code: catalogProducts.code })
      .from(catalogProducts)
      .where(inArray(catalogProducts.code, [...codes]));
    return new Map(rows.map((row) => [row.code, row.id]));
  }

  /** Which of the products (row ids) the coupon lists. */
  async listedProducts(
    couponId: string,
    productIds: readonly string[],
  ): Promise<Set<string>> {
    if (productIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: couponProducts.productId })
      .from(couponProducts)
      .where(
        and(
          eq(couponProducts.couponId, couponId),
          inArray(couponProducts.productId, [...productIds]),
        ),
      );
    return new Set(rows.map((row) => row.id));
  }

  /**
   * Which of the products (row ids) are in a category the coupon lists, or in
   * one under it. Deleted categories do not count.
   */
  async productsInListedCategories(
    couponId: string,
    productIds: readonly string[],
  ): Promise<Set<string>> {
    if (productIds.length === 0) return new Set();
    const result = await this.db.execute(sql`
      with recursive covered (id) as (
        select c.id from catalog.categories c
          join ${couponCategories} t on t.category_id = c.id
         where t.coupon_id = ${couponId} and c.deleted_at is null
        union
        select c.id from catalog.categories c
          join covered on c.parent_id = covered.id
         where c.deleted_at is null
      )
      select distinct pc.product_id from catalog.product_categories pc
        join covered on covered.id = pc.category_id
       where pc.product_id in (${sql.join(
         productIds.map((id) => sql`${id}`),
         sql`, `,
       )})
    `);
    const { rows } = result as { rows: { product_id: string }[] };
    return new Set(rows.map((row) => row.product_id));
  }
}
