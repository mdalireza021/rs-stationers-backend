import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { without } from '../../../test/fixtures/catalog.fixtures.js';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { orders } from '../../database/schema/order.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  DuplicateOrderError,
  MAX_ORDER_NOTES,
  OrderRepository,
} from './order.repository.js';
import { OrderStatus, ShippingStatus } from './order-status.js';
import type { Order, OrderNote } from './schemas/order.schema.js';

const note = (text: string, at = '2026-12-05T10:00:00Z'): OrderNote => ({
  note: text,
  displayToCustomer: false,
  createdAt: new Date(at),
});
const page = { pageNumber: 1, pageSize: 10 };

describe('OrderRepository', () => {
  let testDb: TestDatabase;
  let repo: OrderRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new OrderRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(orders);
  });

  const place = (change: Partial<Order> = {}) => {
    const { createdAt } = placedOrder(change);
    const input = without(placedOrder(change), 'createdAt', 'updatedAt');
    return repo.create({ ...input, ...(createdAt ? { createdAt } : {}) });
  };

  it('takes order ids from the sequence, increasing', async () => {
    const a = await repo.nextOrderId();
    expect(await repo.nextOrderId()).toBe(a + 1);
  });

  it('stores an order whole and reads it back with dated notes', async () => {
    const created = await place();
    expect(created).toMatchObject({
      orderId: 7,
      items: placedOrder().items,
      shippingAddress: placedOrder().shippingAddress,
      orderTotal: 3320,
    });
    expect(created.notes[0].createdAt).toEqual(
      new Date('2026-12-04T12:00:00Z'),
    );
    expect(await repo.findById(7)).toEqual(created);
    expect(await repo.findById(8)).toBeNull();
    expect(
      await repo.findByIdempotencyKey('customer:5', 'checkout-0001'),
    ).toEqual(created);
    expect(
      await repo.findByIdempotencyKey('customer:6', 'checkout-0001'),
    ).toBeNull();
  });

  it('reports a reused idempotency key, once, under concurrency', async () => {
    const results = await Promise.allSettled(
      [7, 8, 9].map((orderId) =>
        place({ orderId, customOrderNumber: `RS-${orderId}` }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) {
      if (r.status === 'rejected')
        expect(r.reason).toBeInstanceOf(DuplicateOrderError);
    }
  });

  describe('transition', () => {
    const from = {
      orderStatus: OrderStatus.Pending,
      paymentStatus: PaymentStatus.Pending,
      shippingStatus: ShippingStatus.NotYetShipped,
    };
    const change = {
      state: { ...from, orderStatus: OrderStatus.Processing },
      timestamps: { processingAt: new Date('2026-12-05T11:00:00Z') },
    };

    it('applies the change and a note only from the expected state', async () => {
      await place();
      const done = await repo.transition(7, from, change, note('Processing'));
      expect(done).toMatchObject({
        orderStatus: OrderStatus.Processing,
        processingAt: new Date('2026-12-05T11:00:00Z'),
      });
      expect(done?.notes.map((n) => n.note)).toEqual([
        'The order was placed',
        'Processing',
      ]);
      expect(await repo.transition(7, from, change, note('Again'))).toBeNull();
      expect((await repo.findById(7))?.notes).toHaveLength(2);
    });

    it('lets one of two concurrent transitions win', async () => {
      await place();
      const results = await Promise.all([
        repo.transition(7, from, change, note('A')),
        repo.transition(7, from, change, note('B')),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect((await repo.findById(7))?.notes).toHaveLength(2);
    });
  });

  describe('applyEdit', () => {
    it('saves only while the order is as it was read and still editable', async () => {
      const created = await place();
      const edit = { orderTotal: 1000, orderSubtotal: 940 };
      const saved = await repo.applyEdit(7, created.updatedAt!, edit, [
        note('Edited'),
      ]);
      expect(saved).toMatchObject(edit);
      expect(saved?.notes).toHaveLength(2);
      // The read is now stale.
      expect(
        await repo.applyEdit(7, created.updatedAt!, edit, [note('Late')]),
      ).toBeNull();
      // A fresh read works again.
      const fresh = await repo.findById(7);
      expect(
        await repo.applyEdit(7, fresh!.updatedAt!, { orderTotal: 5 }, []),
      ).toMatchObject({ orderTotal: 5 });
    });

    it('refuses an order that is no longer editable', async () => {
      await place({
        orderStatus: OrderStatus.Complete,
        shippingStatus: ShippingStatus.Delivered,
        paymentStatus: PaymentStatus.Paid,
      });
      const read = await repo.findById(7);
      expect(
        await repo.applyEdit(7, read!.updatedAt!, { orderTotal: 1 }, []),
      ).toBeNull();
    });
  });

  describe('notes', () => {
    it('adds notes up to the limit', async () => {
      await place({
        notes: Array.from({ length: MAX_ORDER_NOTES - 1 }, (_, i) =>
          note(`n${i}`),
        ),
      });
      expect((await repo.addNote(7, note('last')))?.notes).toHaveLength(
        MAX_ORDER_NOTES,
      );
      expect(await repo.addNote(7, note('too many'))).toBeNull();
      expect(await repo.addNote(99, note('x'))).toBeNull();
    });
  });

  describe('lists', () => {
    beforeEach(async () => {
      await place({
        orderId: 1,
        customOrderNumber: 'RS-000001',
        idempotencyKey: 'k1',
        createdAt: new Date('2026-12-01T00:00:00Z'),
      });
      await place({
        orderId: 2,
        customOrderNumber: 'RS-000002',
        idempotencyKey: 'k2',
        customerId: 6,
        customerEmail: 'bob@shop.com',
        ownerKey: 'customer:6',
        createdAt: new Date('2026-12-02T00:00:00Z'),
        orderStatus: OrderStatus.Complete,
        paymentStatus: PaymentStatus.Paid,
        shippingAddress: { ...placedOrder().shippingAddress, phone: '01999' },
      });
      await place({
        orderId: 3,
        customOrderNumber: 'RS-000003',
        idempotencyKey: 'k3',
        createdAt: new Date('2026-12-02T00:00:00Z'),
      });
    });

    it('lists a customer’s orders newest first, id breaking ties', async () => {
      const result = await repo.findCustomerPage(5, page);
      expect(result.items.map((o) => o.orderId)).toEqual([3, 1]);
      expect(result.totalCount).toBe(2);
      expect(
        (
          await repo.findCustomerPage(5, { pageNumber: 2, pageSize: 1 })
        ).items.map((o) => o.orderId),
      ).toEqual([1]);
    });

    it('filters the admin list and exports it without notes', async () => {
      const ids = async (q = {}) =>
        (await repo.findAdminPage(q, page)).items.map((o) => o.orderId);
      expect(await ids()).toEqual([3, 2, 1]);
      expect(await ids({ orderStatus: OrderStatus.Complete })).toEqual([2]);
      expect(await ids({ paymentStatus: PaymentStatus.Paid })).toEqual([2]);
      expect(
        await ids({ shippingStatus: ShippingStatus.NotYetShipped }),
      ).toEqual([3, 2, 1]);
      expect(await ids({ customerId: 6 })).toEqual([2]);
      expect(
        await ids({ createdFrom: new Date('2026-12-02T00:00:00Z') }),
      ).toEqual([3, 2]);
      expect(
        await ids({ createdTo: new Date('2026-12-01T12:00:00Z') }),
      ).toEqual([1]);
      expect(await ids({ q: 'rs-000002' })).toEqual([2]);
      expect(await ids({ q: 'BOB@' })).toEqual([2]);
      expect(await ids({ q: '01999' })).toEqual([2]);
      expect(await ids({ q: '100%' })).toEqual([]);
      const rows = await repo.findAdminExport({}, 2);
      expect(rows.map((o) => o.orderId)).toEqual([3, 2]);
      expect(rows[0]).not.toHaveProperty('notes');
      expect(rows[0]).not.toHaveProperty('requestHash');
    });
  });
});
