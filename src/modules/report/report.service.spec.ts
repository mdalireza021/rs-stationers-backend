import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { OrderStatus } from '../order/order-status.js';
import {
  AdminBestsellerQueryDto,
  AdminCustomersOverTimeQueryDto,
  AdminLowStockQueryDto,
  AdminOrdersOverTimeQueryDto,
  AdminTopCustomerQueryDto,
} from './dto/admin-report.dto.js';
import { ReportPeriod } from './report-periods.js';
import { ReportRepository } from './report.repository.js';
import { ReportService } from './report.service.js';

// Saturday 5 December 2026, 10:00 in Dhaka.
const NOW = new Date('2026-12-05T04:00:00Z');
const DHAKA = (local: string) => new Date(`${local}+06:00`);
const counted = (count: number, total: number) => ({ count, total });
const windows = (count: number, total: number) => ({
  today: counted(count, total),
  thisWeek: counted(count, total),
  thisMonth: counted(count, total),
  thisYear: counted(count, total),
  allTime: counted(count, total),
});

const query = <T extends object>(type: new () => T, values: Partial<T>): T =>
  Object.assign(new type(), values);

describe('ReportService', () => {
  let service: ReportService;
  const reports = {
    orderTotals: vi.fn(),
    totalsByStatus: vi.fn(),
    ordersOverTime: vi.fn(),
    incompleteOrders: vi.fn(),
    latestOrders: vi.fn(),
    customersOverTime: vi.fn(),
    countCustomersSince: vi.fn(),
    bestsellers: vi.fn(),
    lowStock: vi.fn(),
    countLowStock: vi.fn(),
    neverPurchased: vi.fn(),
    salesByDistrict: vi.fn(),
    topCustomers: vi.fn(),
  };
  const customers = { findContacts: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ReportService,
        { provide: ReportRepository, useValue: reports },
        { provide: CustomerRepository, useValue: customers },
      ],
    }).compile();
    service = moduleRef.get(ReportService);
  });

  it('builds the dashboard from today in Dhaka', async () => {
    reports.orderTotals.mockResolvedValue(counted(3, 4520.004));
    reports.incompleteOrders.mockResolvedValue({
      unpaid: counted(6, 9000),
      notYetShipped: counted(5, 8000),
      pending: counted(4, 7000),
    });
    reports.countCustomersSince.mockResolvedValue(2);
    reports.countLowStock.mockResolvedValue(7);
    reports.latestOrders.mockResolvedValue([placedOrder()]);

    const dashboard = await service.dashboard(NOW);

    const midnight = DHAKA('2026-12-05T00:00:00');
    expect(reports.orderTotals).toHaveBeenCalledWith({ createdFrom: midnight });
    expect(reports.countCustomersSince).toHaveBeenCalledWith(midnight);
    expect(reports.countLowStock).toHaveBeenCalledWith(5);
    expect(reports.latestOrders).toHaveBeenCalledWith(5);
    expect(dashboard).toEqual({
      today: { orderCount: 3, orderTotal: 4520 },
      pendingOrders: 4,
      unpaidOrders: 6,
      notYetShippedOrders: 5,
      newCustomersToday: 2,
      lowStockProducts: 7,
      lowStockThreshold: 5,
      latestOrders: [expect.objectContaining({ orderId: 7 })],
    });
  });

  it('lists every status, and sales without cancelled orders', async () => {
    reports.totalsByStatus.mockResolvedValue([
      { orderStatus: OrderStatus.Pending, windows: windows(2, 100.1) },
      { orderStatus: OrderStatus.Complete, windows: windows(3, 200.2) },
      { orderStatus: OrderStatus.Cancelled, windows: windows(9, 999) },
    ]);

    const report = await service.ordersByStatus(NOW);

    expect(reports.totalsByStatus).toHaveBeenCalledWith({
      today: DHAKA('2026-12-05T00:00:00'),
      thisWeek: DHAKA('2026-12-05T00:00:00'),
      thisMonth: DHAKA('2026-12-01T00:00:00'),
      thisYear: DHAKA('2026-01-01T00:00:00'),
      allTime: null,
    });
    expect(report.statuses.map((s) => s.orderStatus)).toEqual([
      'Pending',
      'Confirmed',
      'Processing',
      'Complete',
      'Cancelled',
    ]);
    expect(report.statuses[1].today).toEqual({ orderCount: 0, orderTotal: 0 });
    expect(report.sales.thisWeek).toEqual({ orderCount: 5, orderTotal: 300.3 });
  });

  describe('ordersOverTime', () => {
    it('lists every period of the last 30 days, empty ones too', async () => {
      reports.ordersOverTime.mockResolvedValue([
        { start: DHAKA('2026-12-04T00:00:00'), count: 2, total: 300 },
        { start: DHAKA('2026-12-05T00:00:00'), count: 1, total: 150.5 },
      ]);

      const report = await service.ordersOverTime(
        query(AdminOrdersOverTimeQueryDto, {
          orderStatus: OrderStatus.Complete,
        }),
        NOW,
      );

      expect(reports.ordersOverTime).toHaveBeenCalledWith(
        expect.objectContaining({
          createdFrom: DHAKA('2026-11-06T00:00:00'),
          createdTo: NOW,
          orderStatus: OrderStatus.Complete,
        }),
        ReportPeriod.Day,
      );
      expect(report.items).toHaveLength(30);
      expect(report.items[0]).toEqual({
        start: DHAKA('2026-11-06T00:00:00'),
        label: '2026-11-06',
        orderCount: 0,
        orderTotal: 0,
      });
      expect(report.items.slice(-2)).toEqual([
        expect.objectContaining({ label: '2026-12-04', orderCount: 2 }),
        expect.objectContaining({ label: '2026-12-05', orderTotal: 150.5 }),
      ]);
      expect(report).toMatchObject({ orderCount: 3, orderTotal: 450.5 });
    });

    it('refuses more than 366 periods', async () => {
      await expect(
        service.ordersOverTime(
          query(AdminOrdersOverTimeQueryDto, {
            createdFrom: DHAKA('2024-01-01T00:00:00'),
          }),
          NOW,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(reports.ordersOverTime).not.toHaveBeenCalled();
    });

    it('refuses a range that ends before it starts', async () => {
      await expect(
        service.ordersOverTime(
          query(AdminOrdersOverTimeQueryDto, {
            createdFrom: DHAKA('2026-12-05T00:00:00'),
            createdTo: DHAKA('2026-12-01T00:00:00'),
          }),
          NOW,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses a start after now when no end is given', async () => {
      await expect(
        service.ordersOverTime(
          query(AdminOrdersOverTimeQueryDto, {
            createdFrom: DHAKA('2027-01-01T00:00:00'),
          }),
          NOW,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('counts registrations per month', async () => {
    reports.customersOverTime.mockResolvedValue([
      { start: DHAKA('2026-12-01T00:00:00'), count: 4 },
    ]);

    const report = await service.customersOverTime(
      query(AdminCustomersOverTimeQueryDto, { period: ReportPeriod.Month }),
      NOW,
    );

    expect(reports.customersOverTime).toHaveBeenCalledWith(
      DHAKA('2026-01-01T00:00:00'),
      NOW,
      ReportPeriod.Month,
    );
    expect(report.items).toHaveLength(12);
    expect(report.items.at(-1)).toEqual({
      start: DHAKA('2026-12-01T00:00:00'),
      label: '2026-12',
      customerCount: 4,
    });
    expect(report.customerCount).toBe(4);
  });

  it('pages bestsellers with rounded amounts', async () => {
    reports.bestsellers.mockResolvedValue({
      items: [
        {
          productId: 1003,
          productName: 'Dust-Free Eraser',
          quantity: 3,
          amount: 45.000001,
        },
      ],
      totalCount: 21,
    });

    const page = await service.bestsellers(
      query(AdminBestsellerQueryDto, {
        pageNumber: 2,
        pageSize: 10,
        orderBy: 'amount',
      }),
    );

    expect(reports.bestsellers).toHaveBeenCalledWith(
      expect.objectContaining({ orderStatus: undefined }),
      'amount',
      { pageNumber: 2, pageSize: 10 },
    );
    expect(page).toEqual({
      items: [expect.objectContaining({ amount: 45 })],
      pageNumber: 2,
      pageSize: 10,
      totalCount: 21,
      totalPages: 3,
    });
  });

  it('describes low-stock combinations as the cart does', async () => {
    const product = sneaker();
    reports.lowStock.mockResolvedValue({
      items: [
        {
          productId: 1001,
          productName: product.name,
          published: true,
          productAttributes: product.attributes,
          sku: 'SNK-13-22',
          stockQuantity: 0,
          combination: {
            attributesKey: '1:13|2:22',
            attributes: [
              { attributeId: 2, valueId: 22 },
              { attributeId: 1, valueId: 13 },
            ],
          },
        },
        {
          productId: 1003,
          productName: 'Dust-Free Eraser',
          published: false,
          productAttributes: [],
          sku: 'ER-DF',
          stockQuantity: 1,
          combination: null,
        },
      ],
      totalCount: 2,
    });

    const page = await service.lowStock(
      query(AdminLowStockQueryDto, { threshold: 1 }),
    );

    expect(reports.lowStock).toHaveBeenCalledWith(1, {
      pageNumber: 1,
      pageSize: 20,
    });
    expect(page.items).toEqual([
      {
        productId: 1001,
        productName: 'Classic Canvas Sneaker',
        sku: 'SNK-13-22',
        attributesKey: '1:13|2:22',
        attributeInfo: 'Size: XL; Color: Green',
        stockQuantity: 0,
        published: true,
      },
      {
        productId: 1003,
        productName: 'Dust-Free Eraser',
        sku: 'ER-DF',
        attributesKey: null,
        attributeInfo: '',
        stockQuantity: 1,
        published: false,
      },
    ]);
    expect(page.threshold).toBe(1);
  });

  it('names top customers as they are now', async () => {
    reports.topCustomers.mockResolvedValue({
      items: [
        { customerId: 5, count: 3, total: 900 },
        { customerId: 6, count: 2, total: 800 },
        { customerId: 7, count: 1, total: 700 },
      ],
      totalCount: 3,
    });
    customers.findContacts.mockResolvedValue([
      {
        customerId: 5,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Doe',
        deleted: false,
        deletedEmail: null,
      },
      {
        customerId: 6,
        email: null,
        firstName: null,
        lastName: null,
        deleted: true,
        deletedEmail: 'sam@example.com',
      },
    ]);

    const page = await service.topCustomers(
      query(AdminTopCustomerQueryDto, {}),
    );

    expect(customers.findContacts).toHaveBeenCalledWith([5, 6, 7]);
    expect(page.items).toEqual([
      {
        customerId: 5,
        customerEmail: 'jane@example.com',
        customerName: 'Jane Doe',
        deleted: false,
        orderCount: 3,
        orderTotal: 900,
      },
      {
        customerId: 6,
        customerEmail: 'sam@example.com',
        customerName: null,
        deleted: true,
        orderCount: 2,
        orderTotal: 800,
      },
      {
        customerId: 7,
        customerEmail: null,
        customerName: null,
        deleted: false,
        orderCount: 1,
        orderTotal: 700,
      },
    ]);
  });
});
