import { eq } from 'drizzle-orm';
import { orders } from '../../src/database/schema/order.js';
import {
  OrderStatus,
  ShippingStatus,
} from '../../src/modules/order/order-status.js';
import { Order } from '../../src/modules/order/schemas/order.schema.js';
import { PaymentStatus } from '../../src/modules/payment/payment-status.js';
import { eraser, notebook, sneaker } from '../fixtures/catalog.fixtures.js';
import {
  janeAddress,
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../fixtures/order.fixtures.js';
import { TestApp } from './support/test-app.js';

/** An order with its own ids, placed at `createdAt`. */
const order = (orderId: number, change: Partial<Order> = {}): Order =>
  placedOrder({
    orderId,
    customOrderNumber: `RS-${orderId}`,
    idempotencyKey: `checkout-${orderId}`,
    createdAt: new Date(),
    ...change,
  });

/** The report pipelines against PostgreSQL: Dhaka days, filters and stock. */
describe('Admin reports against PostgreSQL', () => {
  let store: TestApp;
  let admin: string;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
  });

  const report = async <T>(path: string): Promise<T> => {
    const res = await store
      .call('get', `/admin/reports${path}`, { token: admin })
      .expect(200);
    return (res.body as { data: T }).data;
  };

  interface Period {
    label: string;
    orderCount: number;
    orderTotal: number;
  }

  it('keeps the placing time it is given', async () => {
    const at = new Date('2026-12-04T23:30:00Z');
    await store.insertOrders(order(1, { createdAt: at }));

    const [stored] = await store.db
      .select()
      .from(orders)
      .where(eq(orders.orderId, 1));
    expect(stored.createdAt).toEqual(at);
  });

  it('counts an order at 23:30 UTC on the next Dhaka day and week', async () => {
    await store.insertOrders(
      ...[
        // Friday 4 December, 23:30 in Dhaka.
        order(1, { createdAt: new Date('2026-12-04T17:30:00Z') }),
        // Saturday 5 December, 05:30 in Dhaka: a new day and a new week.
        order(2, { createdAt: new Date('2026-12-04T23:30:00Z') }),
        order(3, {
          createdAt: new Date('2026-12-04T23:40:00Z'),
          orderStatus: OrderStatus.Cancelled,
        }),
      ],
    );

    const days = await report<{ items: Period[] }>(
      '/orders/over-time?createdFrom=2026-12-04&createdTo=2026-12-05',
    );
    expect(days.items).toEqual([
      expect.objectContaining({ label: '2026-12-04', orderCount: 1 }),
      expect.objectContaining({ label: '2026-12-05', orderCount: 1 }),
    ]);

    const weeks = await report<{ items: Period[] }>(
      '/orders/over-time?period=week&createdFrom=2026-11-28&createdTo=2026-12-05',
    );
    expect(weeks.items.map((w) => [w.label, w.orderCount])).toEqual([
      ['2026-11-28', 1],
      ['2026-12-05', 1],
    ]);

    const cancelled = await report<{ items: Period[] }>(
      '/orders/over-time?createdFrom=2026-12-05&createdTo=2026-12-05&orderStatus=Cancelled',
    );
    expect(cancelled.items).toEqual([
      {
        start: '2026-12-04T18:00:00.000Z',
        label: '2026-12-05',
        orderCount: 1,
        orderTotal: 3320,
      },
    ]);
  });

  it('adds up sales by status, product, district and customer', async () => {
    const chattogram = janeAddress({
      districtId: 10,
      districtName: 'Chattogram',
      cityId: null,
      cityName: null,
    });
    await store.insertOrders(
      ...[
        // Pending: unpaid, not yet shipped.
        order(1),
        order(2, {
          orderStatus: OrderStatus.Complete,
          paymentStatus: PaymentStatus.Paid,
          shippingStatus: ShippingStatus.Delivered,
          items: [notebookItem({ quantity: 10, subTotal: 1200 })],
          orderSubtotal: 1200,
          orderTotal: 1260,
        }),
        // A guest's order to Chattogram.
        order(3, {
          customerId: null,
          ownerKey: 'guest:device-3',
          orderStatus: OrderStatus.Processing,
          paymentStatus: PaymentStatus.Paid,
          shippingAddress: chattogram,
          billingAddress: chattogram,
          items: [sneakerItem({ quantity: 1, subTotal: 1450 })],
          orderSubtotal: 1450,
          orderTotal: 1510,
        }),
        // No sale.
        order(4, {
          customerId: 6,
          ownerKey: 'customer:6',
          orderStatus: OrderStatus.Cancelled,
          paymentStatus: PaymentStatus.Voided,
          items: [notebookItem({ quantity: 50, subTotal: 6000 })],
          orderTotal: 6060,
        }),
      ],
    );

    const byStatus = await report<{
      statuses: { orderStatus: string; allTime: object }[];
      sales: { today: object; allTime: object };
    }>('/orders/by-status');
    expect(byStatus.statuses.map((s) => [s.orderStatus, s.allTime])).toEqual([
      ['Pending', { orderCount: 1, orderTotal: 3320 }],
      ['Confirmed', { orderCount: 0, orderTotal: 0 }],
      ['Processing', { orderCount: 1, orderTotal: 1510 }],
      ['Complete', { orderCount: 1, orderTotal: 1260 }],
      ['Cancelled', { orderCount: 1, orderTotal: 6060 }],
    ]);
    expect(byStatus.sales).toMatchObject({
      today: { orderCount: 3, orderTotal: 6090 },
      allTime: { orderCount: 3, orderTotal: 6090 },
    });

    expect(await report('/orders/incomplete')).toEqual({
      unpaid: { orderCount: 1, orderTotal: 3320 },
      notYetShipped: { orderCount: 2, orderTotal: 4830 },
      pending: { orderCount: 1, orderTotal: 3320 },
    });

    const byQuantity = await report<{ items: object[] }>('/bestsellers');
    expect(byQuantity.items).toEqual([
      {
        productId: 1002,
        productName: 'A5 Spiral Notebook',
        quantity: 13,
        amount: 1560,
      },
      {
        productId: 1001,
        productName: 'Classic Canvas Sneaker',
        quantity: 3,
        amount: 4350,
      },
    ]);
    const byAmount = await report<{ items: { productId: number }[] }>(
      '/bestsellers?orderBy=amount&pageSize=1',
    );
    expect(byAmount).toMatchObject({
      items: [{ productId: 1001 }],
      totalCount: 2,
      totalPages: 2,
    });

    expect(await report('/sales-by-district')).toEqual([
      {
        districtId: 14,
        districtName: 'Dhaka',
        orderCount: 2,
        orderTotal: 4580,
      },
      {
        districtId: 10,
        districtName: 'Chattogram',
        orderCount: 1,
        orderTotal: 1510,
      },
    ]);

    // Customer 6's only order was cancelled; guests are not customers.
    expect(await report('/top-customers')).toMatchObject({
      items: [{ customerId: 5, orderCount: 2, orderTotal: 4580 }],
      totalCount: 1,
    });
  });

  it('lists stock running out per combination, and products never ordered', async () => {
    await store.insertProducts(
      sneaker(),
      notebook({ stockQuantity: 2 }),
      eraser(),
      eraser({
        productId: 1004,
        seName: 'old-eraser',
        sku: 'ER-OLD',
        stockQuantity: 0,
        deleted: true,
      }),
    );
    await store.insertOrders(order(1));

    const lowStock = await report<{ items: object[]; totalCount: number }>(
      '/products/low-stock?threshold=3',
    );
    expect(lowStock.items).toEqual([
      {
        productId: 1001,
        productName: 'Classic Canvas Sneaker',
        sku: 'SNK-13-22',
        attributesKey: '1:13|2:22',
        attributeInfo: 'Size: XL; Color: Green',
        stockQuantity: 0,
        published: true,
      },
      expect.objectContaining({
        productId: 1001,
        attributesKey: '1:12|2:23',
        stockQuantity: 2,
      }),
      {
        productId: 1002,
        productName: 'A5 Spiral Notebook',
        sku: 'NB-A5',
        attributesKey: null,
        attributeInfo: '',
        stockQuantity: 2,
        published: true,
      },
      expect.objectContaining({
        productId: 1001,
        attributesKey: '1:11|2:22',
        stockQuantity: 3,
      }),
    ]);

    const dashboard = await report<{ lowStockProducts: number }>('/dashboard');
    // At most 5: the four above, 1:12|2:21 (4) and 1:11|2:21 (5).
    expect(dashboard.lowStockProducts).toBe(6);

    expect(await report('/products/never-purchased')).toMatchObject({
      items: [{ productId: 1003, productName: 'Dust-Free Eraser' }],
      totalCount: 1,
    });
  });

  it('counts accounts created today on the dashboard and over time', async () => {
    await store.customer(3);

    const dashboard = await report<{ newCustomersToday: number }>('/dashboard');
    const overTime = await report<{
      items: { customerCount: number }[];
      customerCount: number;
    }>('/customers/over-time');

    expect(dashboard.newCustomersToday).toBe(2);
    expect(overTime.items).toHaveLength(30);
    expect(overTime.items.at(-1)?.customerCount).toBe(2);
    expect(overTime.customerCount).toBe(2);
  });
});
