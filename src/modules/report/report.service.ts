import { BadRequestException, Injectable } from '@nestjs/common';
import { type PageRequest, totalPages } from '../../common/paging.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { roundMoney } from '../catalog/price.formatter.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { toAdminOrderListItemDto } from '../order/order.mapper.js';
import { OrderStatus } from '../order/order-status.js';
import { attributeInfo } from '../shopping-cart/cart.mapper.js';
import type {
  AdminBestsellerPageDto,
  AdminBestsellerQueryDto,
  AdminCustomersOverTimeDto,
  AdminCustomersOverTimeQueryDto,
  AdminDashboardDto,
  AdminDistrictSalesDto,
  AdminIncompleteOrdersDto,
  AdminLowStockItemDto,
  AdminLowStockPageDto,
  AdminLowStockQueryDto,
  AdminNeverPurchasedPageDto,
  AdminNeverPurchasedQueryDto,
  AdminOrderCountDto,
  AdminOrdersByStatusDto,
  AdminOrdersOverTimeDto,
  AdminOrdersOverTimeQueryDto,
  AdminReportOrderFilterDto,
  AdminReportRangeQueryDto,
  AdminSalesWindowsDto,
  AdminTopCustomerPageDto,
  AdminTopCustomerQueryDto,
} from './dto/admin-report.dto.js';
import { DEFAULT_LOW_STOCK_THRESHOLD } from './dto/admin-report.dto.js';
import {
  DEFAULT_PERIOD_COUNT,
  MAX_REPORT_BUCKETS,
  periodLabel,
  periodStart,
  periodStarts,
  periodsBack,
  ReportPeriod,
  type SalesWindow,
  salesWindowStarts,
} from './report-periods.js';
import {
  type CountAndTotal,
  type LowStockRow,
  type OrderReportFilter,
  ReportRepository,
} from './report.repository.js';

/** How many of the latest orders the dashboard shows. */
export const DASHBOARD_LATEST_ORDERS = 5;

const toCount = ({ count, total }: CountAndTotal): AdminOrderCountDto => ({
  orderCount: count,
  orderTotal: roundMoney(total),
});

const NONE: CountAndTotal = { count: 0, total: 0 };

function invalid(...errors: string[]): BadRequestException {
  return new BadRequestException({ message: VALIDATION_ERROR_MESSAGE, errors });
}

/** The range of a query. @throws BadRequestException when it ends before it starts. */
function checkedRange<T extends AdminReportRangeQueryDto>(query: T): T {
  if (
    query.createdFrom &&
    query.createdTo &&
    query.createdFrom.getTime() > query.createdTo.getTime()
  ) {
    throw invalid('createdFrom must not be after createdTo');
  }
  return query;
}

function orderFilter(query: AdminReportOrderFilterDto): OrderReportFilter {
  checkedRange(query);
  return {
    createdFrom: query.createdFrom,
    createdTo: query.createdTo,
    orderStatus: query.orderStatus,
    paymentStatus: query.paymentStatus,
    shippingStatus: query.shippingStatus,
  };
}

const pageOf = (query: PageRequest): PageRequest => ({
  pageNumber: query.pageNumber,
  pageSize: query.pageSize,
});

function paging(page: PageRequest, totalCount: number) {
  return {
    ...page,
    totalCount,
    totalPages: totalPages(totalCount, page.pageSize),
  };
}

/**
 * The periods an over-time report covers: the given range, or the latest
 * `DEFAULT_PERIOD_COUNT` periods up to now.
 * @throws BadRequestException for a range of more than `MAX_REPORT_BUCKETS` periods.
 */
function span(
  query: AdminReportRangeQueryDto & { period: ReportPeriod },
  now: Date,
): { from: Date; to: Date; starts: Date[] } {
  checkedRange(query);
  const to = query.createdTo ?? now;
  const from =
    query.createdFrom ??
    periodsBack(to, query.period, DEFAULT_PERIOD_COUNT[query.period]);
  if (from.getTime() > to.getTime()) {
    throw invalid('createdFrom must not be after createdTo');
  }
  const starts = periodStarts(from, to, query.period);
  if (!starts) {
    throw invalid(
      `At most ${MAX_REPORT_BUCKETS} periods; narrow the date range or choose a longer period`,
    );
  }
  return { from, to, starts };
}

/**
 * Dashboard and reports for administrators, as nopCommerce's: sales,
 * customers and stock. Sales leave cancelled orders out unless a report is
 * asked for one order status. Days, weeks (from Saturday), months and years
 * are Dhaka's.
 */
@Injectable()
export class ReportService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly customers: CustomerRepository,
  ) {}

  async dashboard(now = new Date()): Promise<AdminDashboardDto> {
    const today = periodStart(now, ReportPeriod.Day);
    const [orders, incomplete, newCustomers, lowStock, latest] =
      await Promise.all([
        this.reports.orderTotals({ createdFrom: today }),
        this.reports.incompleteOrders(),
        this.reports.countCustomersSince(today),
        this.reports.countLowStock(DEFAULT_LOW_STOCK_THRESHOLD),
        this.reports.latestOrders(DASHBOARD_LATEST_ORDERS),
      ]);
    return {
      today: toCount(orders),
      pendingOrders: incomplete.pending.count,
      unpaidOrders: incomplete.unpaid.count,
      notYetShippedOrders: incomplete.notYetShipped.count,
      newCustomersToday: newCustomers,
      lowStockProducts: lowStock,
      lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
      latestOrders: latest.map(toAdminOrderListItemDto),
    };
  }

  /** Order totals of every status, and of sales, from today to all time. */
  async ordersByStatus(now = new Date()): Promise<AdminOrdersByStatusDto> {
    const rows = await this.reports.totalsByStatus(salesWindowStarts(now));
    const windowsOf = (status: OrderStatus) =>
      rows.find((row) => row.orderStatus === status)?.windows;
    const windows = (
      pick: (window: SalesWindow) => CountAndTotal,
    ): AdminSalesWindowsDto => ({
      today: toCount(pick('today')),
      thisWeek: toCount(pick('thisWeek')),
      thisMonth: toCount(pick('thisMonth')),
      thisYear: toCount(pick('thisYear')),
      allTime: toCount(pick('allTime')),
    });

    const sales = rows.filter(
      (row) => row.orderStatus !== OrderStatus.Cancelled,
    );
    return {
      statuses: Object.values(OrderStatus).map((orderStatus) => ({
        orderStatus,
        ...windows((window) => windowsOf(orderStatus)?.[window] ?? NONE),
      })),
      sales: windows((window) =>
        sales.reduce(
          (sum, row) => ({
            count: sum.count + row.windows[window].count,
            total: sum.total + row.windows[window].total,
          }),
          NONE,
        ),
      ),
    };
  }

  /** Orders per period, empty periods included. */
  async ordersOverTime(
    query: AdminOrdersOverTimeQueryDto,
    now = new Date(),
  ): Promise<AdminOrdersOverTimeDto> {
    const { from, to, starts } = span(query, now);
    const rows = await this.reports.ordersOverTime(
      { ...orderFilter(query), createdFrom: from, createdTo: to },
      query.period,
    );
    const byStart = new Map(rows.map((row) => [row.start.getTime(), row]));
    const items = starts.map((start) => {
      const row = byStart.get(start.getTime()) ?? NONE;
      return {
        start,
        label: periodLabel(start, query.period),
        ...toCount(row),
      };
    });
    return {
      period: query.period,
      from,
      to,
      items,
      ...toCount(
        rows.reduce(
          (sum, row) => ({
            count: sum.count + row.count,
            total: sum.total + row.total,
          }),
          NONE,
        ),
      ),
    };
  }

  async incompleteOrders(): Promise<AdminIncompleteOrdersDto> {
    const { unpaid, notYetShipped, pending } =
      await this.reports.incompleteOrders();
    return {
      unpaid: toCount(unpaid),
      notYetShipped: toCount(notYetShipped),
      pending: toCount(pending),
    };
  }

  /** Accounts created per period, empty periods included. */
  async customersOverTime(
    query: AdminCustomersOverTimeQueryDto,
    now = new Date(),
  ): Promise<AdminCustomersOverTimeDto> {
    const { from, to, starts } = span(query, now);
    const rows = await this.reports.customersOverTime(from, to, query.period);
    const byStart = new Map(rows.map((row) => [row.start.getTime(), row]));
    return {
      period: query.period,
      from,
      to,
      items: starts.map((start) => ({
        start,
        label: periodLabel(start, query.period),
        customerCount: byStart.get(start.getTime())?.count ?? 0,
      })),
      customerCount: rows.reduce((sum, row) => sum + row.count, 0),
    };
  }

  async bestsellers(
    query: AdminBestsellerQueryDto,
  ): Promise<AdminBestsellerPageDto> {
    const page = pageOf(query);
    const { items, totalCount } = await this.reports.bestsellers(
      orderFilter(query),
      query.orderBy,
      page,
    );
    return {
      items: items.map((row) => ({ ...row, amount: roundMoney(row.amount) })),
      ...paging(page, totalCount),
    };
  }

  async lowStock(query: AdminLowStockQueryDto): Promise<AdminLowStockPageDto> {
    const page = pageOf(query);
    const { items, totalCount } = await this.reports.lowStock(
      query.threshold,
      page,
    );
    return {
      items: items.map(toLowStockItem),
      ...paging(page, totalCount),
      threshold: query.threshold,
    };
  }

  async neverPurchased(
    query: AdminNeverPurchasedQueryDto,
  ): Promise<AdminNeverPurchasedPageDto> {
    checkedRange(query);
    const page = pageOf(query);
    const { items, totalCount } = await this.reports.neverPurchased(
      { createdFrom: query.createdFrom, createdTo: query.createdTo },
      page,
    );
    return {
      items: items.map((row) => ({
        productId: row.productId,
        productName: row.name,
        sku: row.sku ?? null,
        price: row.price,
        published: row.published,
      })),
      ...paging(page, totalCount),
    };
  }

  async salesByDistrict(
    query: AdminReportOrderFilterDto,
  ): Promise<AdminDistrictSalesDto[]> {
    const rows = await this.reports.salesByDistrict(orderFilter(query));
    return rows.map((row) => ({
      districtId: row.districtId,
      districtName: row.districtName ?? null,
      ...toCount(row),
    }));
  }

  /** Registered customers by order total or count, with who they are now. */
  async topCustomers(
    query: AdminTopCustomerQueryDto,
  ): Promise<AdminTopCustomerPageDto> {
    const page = pageOf(query);
    const { items, totalCount } = await this.reports.topCustomers(
      orderFilter(query),
      query.orderBy,
      page,
    );
    const contacts = await this.customers.findContacts(
      items.map((row) => row.customerId),
    );
    const contactById = new Map(contacts.map((c) => [c.customerId, c]));
    return {
      items: items.map((row) => {
        const contact = contactById.get(row.customerId);
        const name = [contact?.firstName, contact?.lastName]
          .filter(Boolean)
          .join(' ');
        return {
          customerId: row.customerId,
          customerEmail: contact?.email ?? contact?.deletedEmail ?? null,
          customerName: name || null,
          deleted: contact?.deleted === true,
          ...toCount(row),
        };
      }),
      ...paging(page, totalCount),
    };
  }
}

/** A low-stock row, its combination described as the cart describes it. */
function toLowStockItem(row: LowStockRow): AdminLowStockItemDto {
  const selections = new Map<number, number[]>();
  for (const { attributeId, valueId } of row.combination?.attributes ?? []) {
    selections.set(attributeId, [
      ...(selections.get(attributeId) ?? []),
      valueId,
    ]);
  }
  return {
    productId: row.productId,
    productName: row.productName,
    sku: row.sku ?? null,
    attributesKey: row.combination?.attributesKey ?? null,
    attributeInfo: row.combination
      ? attributeInfo(
          { attributes: row.productAttributes },
          [...selections].map(([attributeId, valueIds]) => ({
            attributeId,
            valueIds,
          })),
        )
      : '',
    stockQuantity: row.stockQuantity,
    published: row.published,
  };
}
