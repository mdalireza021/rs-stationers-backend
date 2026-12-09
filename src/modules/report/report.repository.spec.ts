import { ServiceUnavailableException } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  notebook,
  sneaker,
  without,
} from '../../../test/fixtures/catalog.fixtures.js';
import {
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { products } from '../../database/schema/catalog.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { OrderRepository } from '../order/order.repository.js';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import type { Order } from '../order/schemas/order.schema.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  isTimeLimitError,
  orderReportFilter,
  REPORT_TOO_SLOW_MESSAGE,
  ReportRepository,
} from './report.repository.js';
import {
  periodStart,
  ReportPeriod,
  salesWindowStarts,
} from './report-periods.js';

const page = { pageNumber: 1, pageSize: 10 };
const at = (iso: string) => new Date(iso);

/** A fixture product as an admin's input: no ids, flags or times. */
const asInput = (product: Product) =>
  without(product, 'productId', 'deleted', 'createdAt', 'updatedAt');

describe('ReportRepository', () => {
  let testDb: TestDatabase;
  let repo: ReportRepository;
  let orderRepo: OrderRepository;
  let productRepo: ProductRepository;
  let customerRepo: CustomerRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    const ids = new IdSequenceService(testDb.db);
    repo = new ReportRepository(testDb.db);
    orderRepo = new OrderRepository(testDb.db, ids);
    productRepo = new ProductRepository(testDb.db, ids);
    customerRepo = new CustomerRepository(testDb.db, ids);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(orders);
    await testDb.db.delete(products);
    await testDb.db.delete(customers);
  });

  let sequence = 0;
  const place = (change: Partial<Order> = {}) => {
    sequence++;
    const order = without(
      placedOrder({
        orderId: sequence,
        customOrderNumber: `RS-${sequence}`,
        idempotencyKey: `key-${sequence}`,
        ...change,
      }),
      'updatedAt',
    );
    return orderRepo.create(order);
  };

  describe('orderReportFilter', () => {
    it('is a condition (cancelled orders left out by default)', async () => {
      await place({ orderTotal: 100 });
      await place({ orderTotal: 50, orderStatus: OrderStatus.Cancelled });
      expect(await repo.orderTotals({})).toEqual({ count: 1, total: 100 });
      expect(
        await repo.orderTotals({ orderStatus: OrderStatus.Cancelled }),
      ).toEqual({ count: 1, total: 50 });
      expect(orderReportFilter({})).toBeDefined();
    });
  });

  describe('orderTotals', () => {
    it('counts what matches, with ranges and statuses', async () => {
      await place({ orderTotal: 100.5, createdAt: at('2026-12-01T00:00:00Z') });
      await place({
        orderTotal: 200.25,
        paymentStatus: PaymentStatus.Paid,
        createdAt: at('2026-12-03T00:00:00Z'),
      });
      expect(await repo.orderTotals({})).toEqual({ count: 2, total: 300.75 });
      expect(
        await repo.orderTotals({ createdFrom: at('2026-12-02T00:00:00Z') }),
      ).toEqual({ count: 1, total: 200.25 });
      expect(
        await repo.orderTotals({ createdTo: at('2026-12-02T00:00:00Z') }),
      ).toEqual({ count: 1, total: 100.5 });
      expect(
        await repo.orderTotals({ paymentStatus: PaymentStatus.Paid }),
      ).toEqual({ count: 1, total: 200.25 });
      expect(
        await repo.orderTotals({ shippingStatus: ShippingStatus.Delivered }),
      ).toEqual({ count: 0, total: 0 });
    });
  });

  describe('totalsByStatus', () => {
    it('counts each status per sales window', async () => {
      const now = at('2026-12-09T08:00:00Z');
      await place({ orderTotal: 100, createdAt: at('2026-12-09T02:00:00Z') });
      await place({ orderTotal: 40, createdAt: at('2026-11-02T00:00:00Z') });
      await place({
        orderTotal: 7,
        orderStatus: OrderStatus.Cancelled,
        createdAt: at('2025-01-01T00:00:00Z'),
      });
      const rows = await repo.totalsByStatus(salesWindowStarts(now));
      const pending = rows.find((r) => r.orderStatus === OrderStatus.Pending)!;
      expect(pending.windows.today).toEqual({ count: 1, total: 100 });
      expect(pending.windows.thisMonth).toEqual({ count: 1, total: 100 });
      expect(pending.windows.allTime).toEqual({ count: 2, total: 140 });
      const cancelled = rows.find(
        (r) => r.orderStatus === OrderStatus.Cancelled,
      )!;
      expect(cancelled.windows.thisYear).toEqual({ count: 0, total: 0 });
      expect(cancelled.windows.allTime).toEqual({ count: 1, total: 7 });
      expect(rows).toHaveLength(2);
    });
  });

  describe('over time', () => {
    it('groups orders into Dhaka days, weeks starting Saturday, months and years', async () => {
      // 18:30Z on the 5th is 00:30 on the 6th in Dhaka.
      const dates = [
        '2026-12-05T18:30:00Z', // Sun 6 Dec Dhaka
        '2026-12-06T05:00:00Z', // Sun 6 Dec
        '2026-12-04T17:00:00Z', // Fri 4 Dec 23:00 Dhaka
        '2026-11-20T10:00:00Z',
        '2025-06-01T10:00:00Z',
      ];
      for (const d of dates) await place({ orderTotal: 10, createdAt: at(d) });
      for (const period of Object.values(ReportPeriod)) {
        const rows = await repo.ordersOverTime({}, period);
        const expected = new Map<number, number>();
        for (const d of dates) {
          const start = periodStart(at(d), period).getTime();
          expected.set(start, (expected.get(start) ?? 0) + 1);
        }
        expect(rows.map((r) => [r.start.getTime(), r.count])).toEqual(
          [...expected].sort((a, b) => a[0] - b[0]),
        );
        expect(rows.every((r) => r.total === r.count * 10)).toBe(true);
      }
      const days = await repo.ordersOverTime({}, ReportPeriod.Day);
      expect(days.find((d) => d.count === 2)?.start).toEqual(
        at('2026-12-05T18:00:00Z'),
      );
    });

    it('counts accounts created per period, deleted ones included', async () => {
      const a = await customerRepo.create(
        { email: 'a@x.com', phone: '1' } as never,
        'h',
      );
      const b = await customerRepo.create(
        { email: 'b@x.com', phone: '2' } as never,
        'h',
      );
      await customerRepo.softDelete(b.customerId, new Date());
      await testDb.db
        .update(customers)
        .set({ createdAt: at('2026-12-05T18:30:00Z') })
        .where(eq(customers.customerId, a.customerId));
      await testDb.db
        .update(customers)
        .set({ createdAt: at('2026-12-06T01:00:00Z') })
        .where(eq(customers.customerId, b.customerId));
      const rows = await repo.customersOverTime(
        at('2026-12-01T00:00:00Z'),
        at('2026-12-31T00:00:00Z'),
        ReportPeriod.Day,
      );
      expect(rows).toEqual([{ start: at('2026-12-05T18:00:00Z'), count: 2 }]);
      expect(await repo.countCustomersSince(at('2026-12-06T00:00:00Z'))).toBe(
        1,
      );
    });
  });

  describe('incompleteOrders', () => {
    it('counts unpaid, unshipped and pending orders, leaving cancelled ones out', async () => {
      await place({ orderTotal: 10 });
      await place({
        orderTotal: 20,
        orderStatus: OrderStatus.Processing,
        paymentStatus: PaymentStatus.Paid,
      });
      await place({
        orderTotal: 99,
        orderStatus: OrderStatus.Complete,
        paymentStatus: PaymentStatus.Paid,
        shippingStatus: ShippingStatus.Delivered,
      });
      await place({ orderTotal: 5, orderStatus: OrderStatus.Cancelled });
      expect(await repo.incompleteOrders()).toEqual({
        unpaid: { count: 1, total: 10 },
        notYetShipped: { count: 2, total: 30 },
        pending: { count: 1, total: 10 },
      });
    });

    it('is all zero without orders', async () => {
      expect(await repo.incompleteOrders()).toEqual({
        unpaid: { count: 0, total: 0 },
        notYetShipped: { count: 0, total: 0 },
        pending: { count: 0, total: 0 },
      });
    });
  });

  describe('latestOrders', () => {
    it('returns the newest first, notes dated', async () => {
      await place({ createdAt: at('2026-12-01T00:00:00Z') });
      const newest = await place({ createdAt: at('2026-12-02T00:00:00Z') });
      const rows = await repo.latestOrders(1);
      expect(rows.map((o) => o.orderId)).toEqual([newest.orderId]);
      expect(rows[0].notes[0].createdAt).toBeInstanceOf(Date);
    });
  });

  describe('bestsellers', () => {
    it('sums lines per product, ordered by quantity or amount, latest name', async () => {
      await place({
        items: [
          sneakerItem({ quantity: 1, subTotal: 1450, productName: 'Old name' }),
          notebookItem({ quantity: 10, subTotal: 100 }),
        ],
        createdAt: at('2026-12-01T00:00:00Z'),
      });
      await place({
        items: [
          sneakerItem({ quantity: 2, subTotal: 2900, productName: 'New name' }),
        ],
        createdAt: at('2026-12-02T00:00:00Z'),
      });
      await place({
        items: [sneakerItem({ quantity: 50, subTotal: 99999 })],
        orderStatus: OrderStatus.Cancelled,
      });
      const byQuantity = await repo.bestsellers({}, 'quantity', page);
      expect(byQuantity.items).toEqual([
        {
          productId: 1002,
          productName: 'A5 Spiral Notebook',
          quantity: 10,
          amount: 100,
        },
        { productId: 1001, productName: 'New name', quantity: 3, amount: 4350 },
      ]);
      expect(byQuantity.totalCount).toBe(2);
      const byAmount = await repo.bestsellers({}, 'amount', {
        pageNumber: 2,
        pageSize: 1,
      });
      expect(byAmount.items.map((i) => i.productId)).toEqual([1002]);
      expect(byAmount.totalCount).toBe(2);
    });
  });

  describe('stock and purchases', () => {
    it('lists low stock per product and per combination, fewest first', async () => {
      const plain = await productRepo.create({
        ...asInput(
          notebook({ seName: 'plain', stockQuantity: 2, categoryIds: [] }),
        ),
      });
      const variant = await productRepo.create(asInput(sneaker()));
      await productRepo.create(
        asInput(notebook({ seName: 'plenty', stockQuantity: 500 })),
      );
      const gone = await productRepo.create(
        asInput(notebook({ seName: 'gone', stockQuantity: 0 })),
      );
      await productRepo.softDelete(gone.productId);

      const result = await repo.lowStock(3, page);
      expect(result.totalCount).toBe(4);
      expect(await repo.countLowStock(3)).toBe(4);
      // Stock 0, then 2 (the lower product id first), then 3.
      expect(result.items.map((r) => [r.productId, r.stockQuantity])).toEqual([
        [variant.productId, 0],
        [plain.productId, 2],
        [variant.productId, 2],
        [variant.productId, 3],
      ]);
      const combo = result.items.find(
        (r) => r.combination?.attributesKey === '1:13|2:22',
      );
      expect(combo).toMatchObject({
        stockQuantity: 0,
        sku: expect.any(String) as unknown,
      });
      expect(combo?.productAttributes.length).toBeGreaterThan(0);
      const own = result.items.find((r) => r.combination === null);
      expect(own).toMatchObject({
        productId: plain.productId,
        productAttributes: [],
      });
      expect(
        (await repo.lowStock(3, { pageNumber: 2, pageSize: 3 })).items,
      ).toHaveLength(1);
    });

    it('lists products on no counted order, by id', async () => {
      const a = await productRepo.create(asInput(notebook({ seName: 'a' })));
      const b = await productRepo.create(
        asInput(notebook({ seName: 'b', published: false })),
      );
      await place({ items: [notebookItem({ productId: a.productId })] });
      await place({
        items: [notebookItem({ productId: b.productId })],
        orderStatus: OrderStatus.Cancelled,
      });
      const result = await repo.neverPurchased({}, page);
      expect(result.items).toEqual([
        {
          productId: b.productId,
          name: b.name,
          sku: b.sku,
          price: b.price,
          published: false,
        },
      ]);
      expect(result.totalCount).toBe(1);
      expect(
        (
          await repo.neverPurchased(
            { createdFrom: at('2100-01-01T00:00:00Z') },
            page,
          )
        ).totalCount,
      ).toBe(2);
    });
  });

  describe('sales', () => {
    it('totals per delivery district, largest first, with the latest name', async () => {
      const address = (id: number, name: string) => ({
        ...placedOrder().shippingAddress,
        districtId: id,
        districtName: name,
      });
      await place({
        orderTotal: 100,
        shippingAddress: address(1, 'Old'),
        createdAt: at('2026-12-01T00:00:00Z'),
      });
      await place({
        orderTotal: 50,
        shippingAddress: address(1, 'Dhaka'),
        createdAt: at('2026-12-02T00:00:00Z'),
      });
      await place({ orderTotal: 500, shippingAddress: address(2, 'Sylhet') });
      expect(await repo.salesByDistrict({})).toEqual([
        { districtId: 2, districtName: 'Sylhet', count: 1, total: 500 },
        { districtId: 1, districtName: 'Dhaka', count: 2, total: 150 },
      ]);
    });

    it('ranks registered customers by total or count', async () => {
      await place({ customerId: 5, orderTotal: 100 });
      await place({ customerId: 5, orderTotal: 100 });
      await place({ customerId: 6, orderTotal: 500 });
      await place({ customerId: null, orderTotal: 9999 });
      const byTotal = await repo.topCustomers({}, 'total', page);
      expect(byTotal.items).toEqual([
        { customerId: 6, count: 1, total: 500 },
        { customerId: 5, count: 2, total: 200 },
      ]);
      expect(byTotal.totalCount).toBe(2);
      expect(
        (await repo.topCustomers({}, 'count', page)).items[0].customerId,
      ).toBe(5);
    });
  });

  describe('time limit', () => {
    it('recognises PostgreSQL cancelling a query', () => {
      expect(isTimeLimitError({ code: '57014' })).toBe(true);
      expect(isTimeLimitError({ cause: { code: '57014' } })).toBe(true);
      expect(isTimeLimitError(new Error('other'))).toBe(false);
    });

    it('answers 503 when a report runs past its limit', async () => {
      const slow = new ReportRepository({
        transaction: () =>
          Promise.reject(
            Object.assign(new Error('canceled'), { code: '57014' }),
          ),
      } as never);
      const error = await slow.orderTotals({}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(
        (error as ServiceUnavailableException).getResponse(),
      ).toMatchObject({
        message: REPORT_TOO_SLOW_MESSAGE,
      });
    });
  });
});
