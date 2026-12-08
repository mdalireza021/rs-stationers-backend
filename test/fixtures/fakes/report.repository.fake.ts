import type { Page } from '../../../src/common/paging.js';
import type { Order } from '../../../src/modules/order/schemas/order.schema.js';
import type {
  BestsellerRow,
  CountAndTotal,
  DistrictSales,
  IncompleteOrders,
  LowStockRow,
  NeverPurchasedRow,
  PeriodCount,
  PeriodTotals,
  ReportRepository,
  StatusTotals,
  TopCustomerRow,
} from '../../../src/modules/report/report.repository.js';

type PublicApi<T> = Pick<T, keyof T>;

const NONE: CountAndTotal = { count: 0, total: 0 };
const empty = <T>(): Promise<Page<T>> =>
  Promise.resolve({ items: [], totalCount: 0 });

/**
 * Reports of an empty store. A test that needs numbers spies on a method
 * (`vi.spyOn(reportRepository, 'bestsellers')`). The aggregations themselves
 * run against MongoDB in `test/integration/reports.int-spec.ts`.
 */
export class FakeReportRepository implements PublicApi<ReportRepository> {
  orderTotals(): Promise<CountAndTotal> {
    return Promise.resolve(NONE);
  }

  totalsByStatus(): Promise<StatusTotals[]> {
    return Promise.resolve([]);
  }

  ordersOverTime(): Promise<PeriodTotals[]> {
    return Promise.resolve([]);
  }

  incompleteOrders(): Promise<IncompleteOrders> {
    return Promise.resolve({
      unpaid: NONE,
      notYetShipped: NONE,
      pending: NONE,
    });
  }

  latestOrders(): Promise<Order[]> {
    return Promise.resolve([]);
  }

  customersOverTime(): Promise<PeriodCount[]> {
    return Promise.resolve([]);
  }

  countCustomersSince(): Promise<number> {
    return Promise.resolve(0);
  }

  bestsellers(): Promise<Page<BestsellerRow>> {
    return empty();
  }

  lowStock(): Promise<Page<LowStockRow>> {
    return empty();
  }

  countLowStock(): Promise<number> {
    return Promise.resolve(0);
  }

  neverPurchased(): Promise<Page<NeverPurchasedRow>> {
    return empty();
  }

  salesByDistrict(): Promise<DistrictSales[]> {
    return Promise.resolve([]);
  }

  topCustomers(): Promise<Page<TopCustomerRow>> {
    return empty();
  }
}
