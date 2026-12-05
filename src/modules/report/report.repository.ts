import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type AggregateOptions,
  type Model,
  mongo,
  type PipelineStage,
  type QueryFilter,
} from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import {
  type CombinationAttribute,
  Product,
  type ProductAttribute,
} from '../catalog/schemas/product.schema.js';
import { Customer } from '../customer/schemas/customer.schema.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import { Order } from '../order/schemas/order.schema.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  ReportPeriod,
  SALES_WINDOWS,
  type SalesWindow,
  type SalesWindowStarts,
  STORE_TIME_ZONE,
  STORE_WEEK_START,
} from './report-periods.js';

/** How long one report query may run before MongoDB stops it. */
export const REPORT_TIME_LIMIT_MS = 10_000;

const OPTIONS: AggregateOptions = {
  maxTimeMS: REPORT_TIME_LIMIT_MS,
  allowDiskUse: true,
};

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
  productId: number;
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
export function orderReportFilter(
  filter: OrderReportFilter,
): QueryFilter<Order> {
  const query: QueryFilter<Order> = {
    orderStatus: filter.orderStatus ?? { $ne: OrderStatus.Cancelled },
  };
  if (filter.paymentStatus) query.paymentStatus = filter.paymentStatus;
  if (filter.shippingStatus) query.shippingStatus = filter.shippingStatus;
  if (filter.createdFrom || filter.createdTo) {
    query.createdAt = {
      ...(filter.createdFrom && { $gte: filter.createdFrom }),
      ...(filter.createdTo && { $lte: filter.createdTo }),
    };
  }
  return query;
}

/** Whether MongoDB stopped a query for running past its `maxTimeMS`. */
export function isTimeLimitError(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === 50;
}

export const REPORT_TOO_SLOW_MESSAGE = 'The report took too long';

/** Runs a report query, turning MongoDB's time limit into a 503. */
async function timed<T>(query: Promise<T>): Promise<T> {
  try {
    return await query;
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

/** `$dateTrunc` of `field` to the period, in Dhaka. */
function truncated(field: string, period: ReportPeriod) {
  return {
    $dateTrunc: {
      date: field,
      unit: period,
      timezone: STORE_TIME_ZONE,
      ...(period === ReportPeriod.Week && { startOfWeek: STORE_WEEK_START }),
    },
  };
}

/** The latest value of `field` among the grouped orders. */
const latest = (field: string) => ({
  $top: { sortBy: { createdAt: -1, orderId: -1 }, output: field },
});

const pageStage = (page: PageRequest): PipelineStage.Facet => ({
  $facet: {
    items: [{ $skip: skipOf(page) }, { $limit: page.pageSize }],
    total: [{ $count: 'count' }],
  },
});

interface Faceted<T> {
  items: T[];
  total: { count: number }[];
}

const toPage = <T>([result]: Faceted<T>[]): Page<T> => ({
  items: result?.items ?? [],
  totalCount: result?.total[0]?.count ?? 0,
});

const NO_ORDERS: CountAndTotal = { count: 0, total: 0 };

/** Products not deleted. */
const LIVE_PRODUCT = { deleted: { $ne: true } };

/**
 * The aggregations behind the admin reports. Every query has a time limit
 * (`REPORT_TIME_LIMIT_MS`); running past it answers 503.
 */
@Injectable()
export class ReportRepository {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
  ) {}

  /** How many orders match and what they total. */
  async orderTotals(filter: OrderReportFilter): Promise<CountAndTotal> {
    const [row] = await timed(
      this.orders
        .aggregate<CountAndTotal>(
          [
            { $match: orderReportFilter(filter) },
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                total: { $sum: '$orderTotal' },
              },
            },
            { $project: { _id: 0, count: 1, total: 1 } },
          ],
          OPTIONS,
        )
        .exec(),
    );
    return row ?? NO_ORDERS;
  }

  /** Orders of each status in each sales window; statuses with none are left out. */
  async totalsByStatus(starts: SalesWindowStarts): Promise<StatusTotals[]> {
    const group: Record<string, unknown> = { _id: '$orderStatus' };
    for (const window of SALES_WINDOWS) {
      const start = starts[window];
      const inWindow = start ? { $gte: ['$createdAt', start] } : true;
      group[`${window}Count`] = { $sum: { $cond: [inWindow, 1, 0] } };
      group[`${window}Total`] = {
        $sum: { $cond: [inWindow, '$orderTotal', 0] },
      };
    }
    const rows = await timed(
      this.orders
        .aggregate<Record<string, number> & { _id: OrderStatus }>(
          [{ $group: group } as PipelineStage.Group],
          OPTIONS,
        )
        .exec(),
    );
    return rows.map((row) => ({
      orderStatus: row._id,
      windows: Object.fromEntries(
        SALES_WINDOWS.map((window) => [
          window,
          { count: row[`${window}Count`], total: row[`${window}Total`] },
        ]),
      ) as Record<SalesWindow, CountAndTotal>,
    }));
  }

  /** Orders and their totals per period, oldest first; empty periods are left out. */
  ordersOverTime(
    filter: OrderReportFilter,
    period: ReportPeriod,
  ): Promise<PeriodTotals[]> {
    return timed(
      this.orders
        .aggregate<PeriodTotals>(
          [
            { $match: orderReportFilter(filter) },
            {
              $group: {
                _id: truncated('$createdAt', period),
                count: { $sum: 1 },
                total: { $sum: '$orderTotal' },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, start: '$_id', count: 1, total: 1 } },
          ],
          OPTIONS,
        )
        .exec(),
    );
  }

  /** Unpaid, unshipped and pending orders, cancelled ones left out. */
  async incompleteOrders(): Promise<IncompleteOrders> {
    const counted = (condition: object) => ({
      count: { $sum: { $cond: [condition, 1, 0] } },
      total: { $sum: { $cond: [condition, '$orderTotal', 0] } },
    });
    const unpaid = { $eq: ['$paymentStatus', PaymentStatus.Pending] };
    const notYetShipped = {
      $eq: ['$shippingStatus', ShippingStatus.NotYetShipped],
    };
    const pending = { $eq: ['$orderStatus', OrderStatus.Pending] };
    const [row] = await timed(
      this.orders
        .aggregate<IncompleteOrders>(
          [
            {
              $match: {
                orderStatus: { $ne: OrderStatus.Cancelled },
                $or: [
                  { paymentStatus: PaymentStatus.Pending },
                  { shippingStatus: ShippingStatus.NotYetShipped },
                  { orderStatus: OrderStatus.Pending },
                ],
              },
            },
            {
              $group: {
                _id: null,
                unpaidCount: counted(unpaid).count,
                unpaidTotal: counted(unpaid).total,
                notYetShippedCount: counted(notYetShipped).count,
                notYetShippedTotal: counted(notYetShipped).total,
                pendingCount: counted(pending).count,
                pendingTotal: counted(pending).total,
              },
            },
            {
              $project: {
                _id: 0,
                unpaid: { count: '$unpaidCount', total: '$unpaidTotal' },
                notYetShipped: {
                  count: '$notYetShippedCount',
                  total: '$notYetShippedTotal',
                },
                pending: { count: '$pendingCount', total: '$pendingTotal' },
              },
            },
          ],
          OPTIONS,
        )
        .exec(),
    );
    return (
      row ?? { unpaid: NO_ORDERS, notYetShipped: NO_ORDERS, pending: NO_ORDERS }
    );
  }

  /** The latest orders, any status. */
  latestOrders(limit: number): Promise<Order[]> {
    return timed(
      this.orders
        .find()
        .sort({ createdAt: -1, orderId: -1 })
        .limit(limit)
        .maxTimeMS(REPORT_TIME_LIMIT_MS)
        .lean<Order[]>()
        .exec(),
    );
  }

  /** Accounts created per period, oldest first, deleted ones included. */
  customersOverTime(
    from: Date,
    to: Date,
    period: ReportPeriod,
  ): Promise<PeriodCount[]> {
    return timed(
      this.customers
        .aggregate<PeriodCount>(
          [
            { $match: { createdAt: { $gte: from, $lte: to } } },
            {
              $group: {
                _id: truncated('$createdAt', period),
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, start: '$_id', count: 1 } },
          ],
          OPTIONS,
        )
        .exec(),
    );
  }

  /** How many accounts were created since then, deleted ones included. */
  countCustomersSince(since: Date): Promise<number> {
    return timed(
      this.customers
        .countDocuments({ createdAt: { $gte: since } })
        .maxTimeMS(REPORT_TIME_LIMIT_MS)
        .exec(),
    );
  }

  /** Products by quantity sold or by amount, largest first. */
  async bestsellers(
    filter: OrderReportFilter,
    orderBy: BestsellerOrder,
    page: PageRequest,
  ): Promise<Page<BestsellerRow>> {
    const rows = await timed(
      this.orders
        .aggregate<Faceted<BestsellerRow>>(
          [
            { $match: orderReportFilter(filter) },
            { $unwind: '$items' },
            {
              $group: {
                _id: '$items.productId',
                productName: latest('$items.productName'),
                quantity: { $sum: '$items.quantity' },
                amount: { $sum: '$items.subTotal' },
              },
            },
            {
              $sort:
                orderBy === 'quantity'
                  ? { quantity: -1, amount: -1, _id: 1 }
                  : { amount: -1, quantity: -1, _id: 1 },
            },
            {
              $project: {
                _id: 0,
                productId: '$_id',
                productName: 1,
                quantity: 1,
                amount: 1,
              },
            },
            pageStage(page),
          ],
          OPTIONS,
        )
        .exec(),
    );
    return toPage(rows);
  }

  /**
   * Products, and attribute combinations, with at most `threshold` in stock,
   * fewest first. Deleted products are left out; unpublished ones are not.
   */
  async lowStock(
    threshold: number,
    page: PageRequest,
  ): Promise<Page<LowStockRow>> {
    const rows = await timed(
      this.products
        .aggregate<Faceted<LowStockRow>>(
          [...this.lowStockRows(threshold), pageStage(page)],
          OPTIONS,
        )
        .exec(),
    );
    return toPage(rows);
  }

  /** How many rows `lowStock` has. */
  async countLowStock(threshold: number): Promise<number> {
    const [row] = await timed(
      this.products
        .aggregate<{ count: number }>(
          [...this.lowStockRows(threshold), { $count: 'count' }],
          OPTIONS,
        )
        .exec(),
    );
    return row?.count ?? 0;
  }

  private lowStockRows(threshold: number): PipelineStage[] {
    const hasCombinations = {
      $gt: [{ $size: { $ifNull: ['$combinations', []] } }, 0],
    };
    return [
      {
        $match: {
          ...LIVE_PRODUCT,
          $or: [
            { stockQuantity: { $lte: threshold } },
            { 'combinations.stockQuantity': { $lte: threshold } },
          ],
        },
      },
      {
        $project: {
          _id: 0,
          productId: 1,
          productName: '$name',
          published: 1,
          productAttributes: {
            $cond: [hasCombinations, { $ifNull: ['$attributes', []] }, []],
          },
          row: {
            $cond: [
              hasCombinations,
              {
                $map: {
                  input: '$combinations',
                  as: 'c',
                  in: {
                    sku: { $ifNull: ['$$c.sku', '$sku'] },
                    stockQuantity: '$$c.stockQuantity',
                    combination: {
                      attributesKey: '$$c.attributesKey',
                      attributes: '$$c.attributes',
                    },
                  },
                },
              },
              [
                {
                  sku: '$sku',
                  stockQuantity: '$stockQuantity',
                  combination: null,
                },
              ],
            ],
          },
        },
      },
      { $unwind: '$row' },
      { $match: { 'row.stockQuantity': { $lte: threshold } } },
      {
        $sort: {
          'row.stockQuantity': 1,
          productId: 1,
          'row.combination.attributesKey': 1,
        },
      },
      {
        $project: {
          productId: 1,
          productName: 1,
          published: 1,
          productAttributes: 1,
          sku: '$row.sku',
          stockQuantity: '$row.stockQuantity',
          combination: '$row.combination',
        },
      },
    ];
  }

  /**
   * Products on no order in the range, cancelled orders left out, by id.
   * Deleted products are left out; unpublished ones are not.
   */
  async neverPurchased(
    range: Pick<OrderReportFilter, 'createdFrom' | 'createdTo'>,
    page: PageRequest,
  ): Promise<Page<NeverPurchasedRow>> {
    const sold = await timed(
      this.orders
        .aggregate<{ _id: number }>(
          [
            { $match: orderReportFilter(range) },
            { $unwind: '$items' },
            { $group: { _id: '$items.productId' } },
          ],
          OPTIONS,
        )
        .exec(),
    );
    const filter: QueryFilter<Product> = {
      ...LIVE_PRODUCT,
      productId: { $nin: sold.map((row) => row._id) },
    };
    const [items, totalCount] = await timed(
      Promise.all([
        this.products
          .find(filter, {
            _id: 0,
            productId: 1,
            name: 1,
            sku: 1,
            price: 1,
            published: 1,
          })
          .sort({ productId: 1 })
          .skip(skipOf(page))
          .limit(page.pageSize)
          .maxTimeMS(REPORT_TIME_LIMIT_MS)
          .lean<NeverPurchasedRow[]>()
          .exec(),
        this.products
          .countDocuments(filter)
          .maxTimeMS(REPORT_TIME_LIMIT_MS)
          .exec(),
      ]),
    );
    return { items, totalCount };
  }

  /** Orders and their totals per delivery district, largest total first. */
  salesByDistrict(filter: OrderReportFilter): Promise<DistrictSales[]> {
    return timed(
      this.orders
        .aggregate<DistrictSales>(
          [
            { $match: orderReportFilter(filter) },
            {
              $group: {
                _id: '$shippingAddress.districtId',
                districtName: latest('$shippingAddress.districtName'),
                count: { $sum: 1 },
                total: { $sum: '$orderTotal' },
              },
            },
            { $sort: { total: -1, count: -1, _id: 1 } },
            {
              $project: {
                _id: 0,
                districtId: '$_id',
                districtName: 1,
                count: 1,
                total: 1,
              },
            },
          ],
          OPTIONS,
        )
        .exec(),
    );
  }

  /** Registered customers by order total or by order count, largest first. */
  async topCustomers(
    filter: OrderReportFilter,
    orderBy: TopCustomerOrder,
    page: PageRequest,
  ): Promise<Page<TopCustomerRow>> {
    const rows = await timed(
      this.orders
        .aggregate<Faceted<TopCustomerRow>>(
          [
            {
              $match: {
                ...orderReportFilter(filter),
                customerId: { $type: 'number' },
              },
            },
            {
              $group: {
                _id: '$customerId',
                count: { $sum: 1 },
                total: { $sum: '$orderTotal' },
              },
            },
            {
              $sort:
                orderBy === 'total'
                  ? { total: -1, count: -1, _id: 1 }
                  : { count: -1, total: -1, _id: 1 },
            },
            { $project: { _id: 0, customerId: '$_id', count: 1, total: 1 } },
            pageStage(page),
          ],
          OPTIONS,
        )
        .exec(),
    );
    return toPage(rows);
  }
}
