import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  lte,
  ne,
  type SQL,
  sql,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { pgErrorCode } from '../../database/duplicate-key.js';
import { customers } from '../../database/schema/customer.js';
import { products } from '../../database/schema/catalog.js';
import { orders } from '../../database/schema/order.js';
import type {
  CombinationAttribute,
  ProductAttribute,
} from '../catalog/schemas/product.schema.js';
import { toOrder } from '../order/order.repository.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import type { Order } from '../order/schemas/order.schema.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  ReportPeriod,
  SALES_WINDOWS,
  type SalesWindow,
  type SalesWindowStarts,
  STORE_TIME_ZONE,
  STORE_WEEK_START,
} from './report-periods.js';

/** How long one report query may run before PostgreSQL stops it. */
export const REPORT_TIME_LIMIT_MS = 10_000;

/** PostgreSQL's `query_canceled`, as raised by `statement_timeout`. */
const QUERY_CANCELED = '57014';

/** Which orders a report counts. */
export interface OrderReportFilter {
  createdFrom?: Date;
  createdTo?: Date;
  /** One status; without it, every status but Cancelled. */
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
  shippingStatus?: ShippingStatus;
}

export interface CountAndTotal {
  count: number;
  total: number;
}

/** A period of an over-time report: its start and what it holds. */
export interface PeriodCount {
  start: Date;
  count: number;
}

export interface PeriodTotals extends PeriodCount {
  total: number;
}

/** Orders of one status in each sales window. */
export interface StatusTotals {
  orderStatus: OrderStatus;
  windows: Record<SalesWindow, CountAndTotal>;
}

/** Orders still to finish, as nopCommerce's "Incomplete orders". */
export interface IncompleteOrders {
  /** Payment pending. */
  unpaid: CountAndTotal;
  notYetShipped: CountAndTotal;
  /** Order status Pending. */
  pending: CountAndTotal;
}

export type BestsellerOrder = 'quantity' | 'amount';

export interface BestsellerRow {
  /** 0 for a new-catalog product, named by `catalogProductId`. */
  productId: number;
  catalogProductId?: number;
  /** The name on the latest order. */
  productName: string;
  quantity: number;
  /** What the lines came to, after product discounts. */
  amount: number;
}

/** A product, or one of its attribute combinations, running out. */
export interface LowStockRow {
  productId: number;
  productName: string;
  published: boolean;
  /** The product's attributes, to describe the combination. */
  productAttributes: ProductAttribute[];
  sku: string | null;
  stockQuantity: number;
  /** Null for the product's own stock (a product without combinations). */
  combination: {
    attributesKey: string;
    attributes: CombinationAttribute[];
  } | null;
}

export interface NeverPurchasedRow {
  productId: number;
  name: string;
  sku: string | null;
  price: number;
  published: boolean;
}

export interface DistrictSales extends CountAndTotal {
  districtId: number;
  /** The name on the latest order. */
  districtName: string | null;
}

export type TopCustomerOrder = 'total' | 'count';

export interface TopCustomerRow extends CountAndTotal {
  customerId: number;
}

/**
 * The orders a report counts. Without an order status, cancelled orders are
 * left out: they are no sales.
 */
export function orderReportFilter(filter: OrderReportFilter): SQL {
  return and(
    filter.orderStatus
      ? eq(orders.orderStatus, filter.orderStatus)
      : ne(orders.orderStatus, OrderStatus.Cancelled),
    filter.paymentStatus
      ? eq(orders.paymentStatus, filter.paymentStatus)
      : undefined,
    filter.shippingStatus
      ? eq(orders.shippingStatus, filter.shippingStatus)
      : undefined,
    filter.createdFrom ? gte(orders.createdAt, filter.createdFrom) : undefined,
    filter.createdTo ? lte(orders.createdAt, filter.createdTo) : undefined,
  ) as SQL;
}

/** Whether PostgreSQL stopped a query for running past its time limit. */
export function isTimeLimitError(error: unknown): boolean {
  return pgErrorCode(error) === QUERY_CANCELED;
}

export const REPORT_TOO_SLOW_MESSAGE = 'The report took too long';

/**
 * `column` cut down to the period, in Dhaka: the instant the period starts.
 * Weeks start on Saturday: PostgreSQL's weeks start on Monday, so the week is
 * found two days later and moved back.
 */
function truncated(column: SQL | object, period: ReportPeriod): SQL {
  const local = sql`(${column} at time zone ${sql.raw(`'${STORE_TIME_ZONE}'`)})`;
  const start =
    period === ReportPeriod.Week && STORE_WEEK_START === 'saturday'
      ? sql`date_trunc('week', ${local} + interval '2 days') - interval '2 days'`
      : sql`date_trunc(${sql.raw(`'${period}'`)}, ${local})`;
  return sql`(${start}) at time zone ${sql.raw(`'${STORE_TIME_ZONE}'`)}`;
}

/** The rows of a raw query's result, whichever driver ran it. */
function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return (result as { rows?: T[] }).rows ?? [];
}

const NO_ORDERS: CountAndTotal = { count: 0, total: 0 };

/** Each money sum as a number; PostgreSQL returns numerics as text. */
const money = (column: object): SQL<number> =>
  sql<number>`coalesce(sum(${column}), 0)::float8`;

/** Orders joined to their lines, one row per line, the line as `item`. */
const ORDER_LINES = sql`${orders}, jsonb_array_elements(${orders.items}) as item`;

/** The latest value of `expression` among the grouped orders. */
const latest = (expression: SQL): SQL =>
  sql`(array_agg(${expression} order by ${orders.createdAt} desc, ${orders.orderId} desc))[1]`;

/**
 * The aggregations behind the admin reports. Every query has a time limit
 * (`REPORT_TIME_LIMIT_MS`); running past it answers 503.
 */
@Injectable()
export class ReportRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** How many orders match and what they total. */
  async orderTotals(filter: OrderReportFilter): Promise<CountAndTotal> {
    const [row] = await this.timed((db) =>
      db
        .select({
          count: sql<number>`count(*)::int`,
          total: money(orders.orderTotal),
        })
        .from(orders)
        .where(orderReportFilter(filter)),
    );
    return row.count === 0 ? NO_ORDERS : row;
  }

  /** Orders of each status in each sales window; statuses with none are left out. */
  async totalsByStatus(starts: SalesWindowStarts): Promise<StatusTotals[]> {
    const columns: Record<string, SQL<number>> = {};
    for (const window of SALES_WINDOWS) {
      const start = starts[window];
      const inWindow = start
        ? sql`filter (where ${gte(orders.createdAt, start)})`
        : sql``;
      columns[`${window}Count`] = sql<number>`(count(*) ${inWindow})::int`;
      columns[`${window}Total`] =
        sql<number>`coalesce(sum(${orders.orderTotal}) ${inWindow}, 0)::float8`;
    }
    const rows = await this.timed((db) =>
      db
        .select({ orderStatus: orders.orderStatus, ...columns })
        .from(orders)
        .groupBy(orders.orderStatus),
    );
    return rows.map((row: Record<string, number | OrderStatus>) => ({
      orderStatus: row.orderStatus as OrderStatus,
      windows: Object.fromEntries(
        SALES_WINDOWS.map((window) => [
          window,
          {
            count: row[`${window}Count`] as number,
            total: row[`${window}Total`] as number,
          },
        ]),
      ) as Record<SalesWindow, CountAndTotal>,
    }));
  }

  /** Orders and their totals per period, oldest first; empty periods are left out. */
  ordersOverTime(
    filter: OrderReportFilter,
    period: ReportPeriod,
  ): Promise<PeriodTotals[]> {
    return this.timed(async (db) => {
      const start = truncated(orders.createdAt, period);
      const rows = await db
        .select({
          start: sql<string>`${start}`.as('start'),
          count: sql<number>`count(*)::int`,
          total: money(orders.orderTotal),
        })
        .from(orders)
        .where(orderReportFilter(filter))
        .groupBy(sql`"start"`)
        .orderBy(sql`"start"`);
      return rows.map((row) => ({ ...row, start: new Date(row.start) }));
    });
  }

  /** Unpaid, unshipped and pending orders, cancelled ones left out. */
  async incompleteOrders(): Promise<IncompleteOrders> {
    const unpaid = eq(orders.paymentStatus, PaymentStatus.Pending);
    const notYetShipped = eq(
      orders.shippingStatus,
      ShippingStatus.NotYetShipped,
    );
    const pending = eq(orders.orderStatus, OrderStatus.Pending);
    const counted = (condition: SQL): [SQL<number>, SQL<number>] => [
      sql<number>`(count(*) filter (where ${condition}))::int`,
      sql<number>`coalesce(sum(${orders.orderTotal}) filter (where ${condition}), 0)::float8`,
    ];
    const [unpaidCount, unpaidTotal] = counted(unpaid);
    const [shipCount, shipTotal] = counted(notYetShipped);
    const [pendingCount, pendingTotal] = counted(pending);
    const [row] = await this.timed((db) =>
      db
        .select({
          unpaidCount,
          unpaidTotal,
          shipCount,
          shipTotal,
          pendingCount,
          pendingTotal,
        })
        .from(orders)
        .where(
          and(
            ne(orders.orderStatus, OrderStatus.Cancelled),
            sql`(${unpaid} or ${notYetShipped} or ${pending})`,
          ),
        ),
    );
    return {
      unpaid: { count: row.unpaidCount, total: row.unpaidTotal },
      notYetShipped: { count: row.shipCount, total: row.shipTotal },
      pending: { count: row.pendingCount, total: row.pendingTotal },
    };
  }

  /** The latest orders, any status. */
  async latestOrders(limit: number): Promise<Order[]> {
    const rows = await this.timed((db) =>
      db
        .select()
        .from(orders)
        .orderBy(desc(orders.createdAt), desc(orders.orderId))
        .limit(limit),
    );
    return rows.map(toOrder);
  }

  /** Accounts created per period, oldest first, deleted ones included. */
  customersOverTime(
    from: Date,
    to: Date,
    period: ReportPeriod,
  ): Promise<PeriodCount[]> {
    return this.timed(async (db) => {
      const start = truncated(customers.createdAt, period);
      const rows = await db
        .select({
          start: sql<string>`${start}`.as('start'),
          count: sql<number>`count(*)::int`,
        })
        .from(customers)
        .where(
          and(gte(customers.createdAt, from), lte(customers.createdAt, to)),
        )
        .groupBy(sql`"start"`)
        .orderBy(sql`"start"`);
      return rows.map((row) => ({ ...row, start: new Date(row.start) }));
    });
  }

  /** How many accounts were created since then, deleted ones included. */
  async countCustomersSince(since: Date): Promise<number> {
    const [row] = await this.timed((db) =>
      db
        .select({ value: count() })
        .from(customers)
        .where(gte(customers.createdAt, since)),
    );
    return row.value;
  }

  /** Products by quantity sold or by amount, largest first. */
  bestsellers(
    filter: OrderReportFilter,
    orderBy: BestsellerOrder,
    page: PageRequest,
  ): Promise<Page<BestsellerRow>> {
    return this.timed(async (db) => {
      const groups = sql`
        select (item->>'productId')::int as "productId",
               (item->>'catalogProductId')::int as "catalogProductId",
               ${latest(sql`item->>'productName'`)} as "productName",
               coalesce(sum((item->>'quantity')::int), 0)::int as "quantity",
               coalesce(sum((item->>'subTotal')::numeric), 0)::float8 as "amount"
        from ${ORDER_LINES}
        where ${orderReportFilter(filter)}
        group by 1, 2`;
      const order =
        orderBy === 'quantity'
          ? sql`"quantity" desc, "amount" desc, "productId", "catalogProductId"`
          : sql`"amount" desc, "quantity" desc, "productId", "catalogProductId"`;
      const [items, total] = await Promise.all([
        db.execute(
          sql`select * from (${groups}) g order by ${order} limit ${page.pageSize} offset ${skipOf(page)}`,
        ),
        db.execute(sql`select count(*)::int as "count" from (${groups}) g`),
      ]);
      return {
        items: rowsOf<BestsellerRow>(items).map(
          ({ catalogProductId, ...row }) => ({
            ...row,
            ...(catalogProductId ? { catalogProductId } : {}),
          }),
        ),
        totalCount: rowsOf<{ count: number }>(total)[0]?.count ?? 0,
      };
    });
  }

  /**
   * Products, and attribute combinations, with at most `threshold` in stock,
   * fewest first. Deleted products are left out; unpublished ones are not.
   */
  lowStock(threshold: number, page: PageRequest): Promise<Page<LowStockRow>> {
    return this.timed(async (db) => {
      const rows = this.lowStockRows(threshold);
      const [items, total] = await Promise.all([
        db.execute(
          sql`select * from (${rows}) r order by "stockQuantity", "productId", "combination"->>'attributesKey' limit ${page.pageSize} offset ${skipOf(page)}`,
        ),
        db.execute(sql`select count(*)::int as "count" from (${rows}) r`),
      ]);
      return {
        items: rowsOf<LowStockRow>(items),
        totalCount: rowsOf<{ count: number }>(total)[0]?.count ?? 0,
      };
    });
  }

  /** How many rows `lowStock` has. */
  async countLowStock(threshold: number): Promise<number> {
    const [row] = await this.timed(async (db) =>
      rowsOf<{ count: number }>(
        await db.execute(
          sql`select count(*)::int as "count" from (${this.lowStockRows(threshold)}) r`,
        ),
      ),
    );
    return row?.count ?? 0;
  }

  /** One row per product without combinations, one per combination otherwise. */
  private lowStockRows(threshold: number): SQL {
    return sql`
      select p.product_id as "productId", p.name as "productName",
             p.published as "published", '[]'::jsonb as "productAttributes",
             p.sku as "sku", p.stock_quantity as "stockQuantity",
             null::jsonb as "combination"
      from products p
      where not p.deleted and p.stock_quantity <= ${threshold}
        and not exists (select 1 from product_combinations c where c.product_id = p.product_id)
      union all
      select p.product_id, p.name, p.published, p.attributes,
             coalesce(c.sku, p.sku), c.stock_quantity,
             jsonb_build_object('attributesKey', c.attributes_key, 'attributes', c.attributes)
      from products p
      join product_combinations c on c.product_id = p.product_id
      where not p.deleted and c.stock_quantity <= ${threshold}`;
  }

  /**
   * Products on no order in the range, cancelled orders left out, by id.
   * Deleted products are left out; unpublished ones are not.
   */
  neverPurchased(
    range: Pick<OrderReportFilter, 'createdFrom' | 'createdTo'>,
    page: PageRequest,
  ): Promise<Page<NeverPurchasedRow>> {
    const where = and(
      eq(products.deleted, false),
      sql`not exists (
        select 1 from ${ORDER_LINES}
        where ${orderReportFilter(range)}
          and (item->>'productId')::int = ${products.productId}
      )`,
    );
    return this.timed(async (db) => {
      const [items, [total]] = await Promise.all([
        db
          .select({
            productId: products.productId,
            name: products.name,
            sku: products.sku,
            price: products.price,
            published: products.published,
          })
          .from(products)
          .where(where)
          .orderBy(products.productId)
          .offset(skipOf(page))
          .limit(page.pageSize),
        db.select({ value: count() }).from(products).where(where),
      ]);
      return { items, totalCount: total.value };
    });
  }

  /** Orders and their totals per delivery district, largest total first. */
  salesByDistrict(filter: OrderReportFilter): Promise<DistrictSales[]> {
    return this.timed(async (db) =>
      rowsOf<DistrictSales>(
        await db.execute(sql`
          select (${orders.shippingAddress}->>'districtId')::int as "districtId",
                 ${latest(sql`${orders.shippingAddress}->>'districtName'`)} as "districtName",
                 count(*)::int as "count",
                 coalesce(sum(${orders.orderTotal}), 0)::float8 as "total"
          from ${orders}
          where ${orderReportFilter(filter)}
          group by 1
          order by "total" desc, "count" desc, "districtId"`),
      ),
    );
  }

  /** Registered customers by order total or by order count, largest first. */
  topCustomers(
    filter: OrderReportFilter,
    orderBy: TopCustomerOrder,
    page: PageRequest,
  ): Promise<Page<TopCustomerRow>> {
    return this.timed(async (db) => {
      const groups = sql`
        select ${orders.customerId} as "customerId", count(*)::int as "count",
               coalesce(sum(${orders.orderTotal}), 0)::float8 as "total"
        from ${orders}
        where ${and(orderReportFilter(filter), isNotNull(orders.customerId))}
        group by 1`;
      const order =
        orderBy === 'total'
          ? sql`"total" desc, "count" desc, "customerId"`
          : sql`"count" desc, "total" desc, "customerId"`;
      const [items, total] = await Promise.all([
        db.execute(
          sql`select * from (${groups}) g order by ${order} limit ${page.pageSize} offset ${skipOf(page)}`,
        ),
        db.execute(sql`select count(*)::int as "count" from (${groups}) g`),
      ]);
      return {
        items: rowsOf<TopCustomerRow>(items),
        totalCount: rowsOf<{ count: number }>(total)[0]?.count ?? 0,
      };
    });
  }

  /**
   * Runs a report query in a transaction with a time limit, turning
   * PostgreSQL's cancellation into a 503. `set local` keeps the limit to this
   * transaction, as a pooled connection requires.
   */
  private async timed<T>(work: (db: Database) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await tx.execute(
          sql.raw(`set local statement_timeout = ${REPORT_TIME_LIMIT_MS}`),
        );
        return work(tx);
      });
    } catch (error) {
      if (isTimeLimitError(error)) {
        throw new ServiceUnavailableException({
          message: REPORT_TOO_SLOW_MESSAGE,
          errors: ['Narrow the date range or the filters and try again'],
        });
      }
      throw error;
    }
  }
}
