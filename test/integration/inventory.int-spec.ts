import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import {
  catalogInventoryLevels,
  catalogInventoryMovements,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { ReservationsService } from '../../src/modules/inventory/reservations.service.js';
import { TestApp } from './support/test-app.js';

const BASE = '/admin/catalog';

interface Stock {
  variantId: number;
  onHandQty: number;
  reservedQty: number;
  safetyStockQty: number;
  availableQty: number;
  status: string;
}

const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const code = (res: { body: unknown }) => (res.body as { code: string }).code;
const refused = (errorCode: string) =>
  expect.objectContaining({ code: errorCode }) as unknown;

describe('Inventory', () => {
  let store: TestApp;
  let admin: string;
  let reservations: ReservationsService;
  let counter = 0;

  beforeAll(async () => {
    store = await TestApp.start();
    reservations = store.app.get(ReservationsService);
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
  });

  const call = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    body?: object,
  ) => {
    const request = store.call(method, `${BASE}${path}`, { token: admin });
    return body ? request.send(body) : request;
  };

  /** A published SIMPLE product with a priced variant; the variant's code. */
  async function item(onHand = 0): Promise<number> {
    const n = ++counter;
    const productId = randomUUID();
    const variantId = randomUUID();
    await store.db.insert(catalogProducts).values({
      id: productId,
      code: n,
      name: `Pen ${n}`,
      slug: `pen-${n}`,
    });
    await store.db.insert(catalogProductVariants).values({
      id: variantId,
      code: n,
      productId,
      sku: `PEN-${n}`,
      isDefault: true,
    });
    await store.db
      .insert(catalogVariantPrices)
      .values({ variantId, regularPrice: '10.00' });
    // Publishing needs a price, not stock.
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() })
      .where(eq(catalogProducts.id, productId));
    if (onHand > 0) await adjust(n, 'RECEIPT', onHand).expect(200);
    return n;
  }

  const adjust = (
    variantId: number,
    type: string,
    quantity: number,
    requestId?: string,
  ) =>
    call('post', '/inventory/adjustments', {
      requestId,
      items: [{ variantId, type, quantity }],
    });

  const settings = (variantId: number, body: object) =>
    call('put', `/inventory/${variantId}/settings`, body).expect(200);

  const stock = async (variantId: number) =>
    data<Stock>(await call('get', `/inventory/${variantId}`).expect(200));

  const reserve = (
    reference: string,
    items: [number, number][],
    now?: Date,
    ttlSeconds?: number,
  ) =>
    reservations.reserve(
      {
        reference,
        items: items.map(([variantId, quantity]) => ({ variantId, quantity })),
        ttlSeconds,
      },
      now,
    );

  const movements = async (variantId: number) =>
    data<{
      items: { type: string; onHandAfter: number; reservedAfter: number }[];
    }>(await call('get', `/inventory/${variantId}/movements`).expect(200))
      .items;

  /** The history of each level adds up to what the level holds. */
  async function expectBalanced(): Promise<void> {
    const { rows } = (await store.db.execute(sql`
      select l.variant_id from catalog.inventory_levels l
        left join catalog.inventory_movements m
          on m.variant_id = l.variant_id and m.location_id = l.location_id
       group by l.variant_id, l.location_id
      having l.on_hand_qty <> coalesce(sum(m.on_hand_delta), 0)
          or l.reserved_qty <> coalesce(sum(m.reserved_delta), 0)
          or l.safety_stock_qty <> coalesce(sum(m.safety_stock_delta), 0)
    `)) as { rows: unknown[] };
    expect(rows).toEqual([]);
  }

  const LONG_AGO = new Date('2020-01-01T00:00:00Z');

  it('is for administrators and the job secret only', async () => {
    await store.call('get', `${BASE}/inventory`).expect(401);
    const customer = await store.customer(1);
    await store
      .call('get', `${BASE}/inventory`, { token: customer })
      .expect(403);
    await store.call('post', '/internal/jobs/expire-reservations').expect(401);
    await store
      .call('post', '/internal/jobs/expire-reservations', { token: admin })
      .expect(401);
  });

  it('adjusts stock and keeps the history', async () => {
    const pen = await item();
    expect(await stock(pen)).toMatchObject({
      onHandQty: 0,
      status: 'OUT_OF_STOCK',
    });

    await adjust(pen, 'RECEIPT', 10).expect(200);
    await adjust(pen, 'ADJUSTMENT', -3).expect(200);
    await adjust(pen, 'RETURN', 1).expect(200);
    await adjust(pen, 'COUNT', 5).expect(200);
    await settings(pen, { safetyStockQty: 2, lowStockThreshold: 3 });

    expect(await stock(pen)).toMatchObject({
      onHandQty: 5,
      safetyStockQty: 2,
      availableQty: 3,
      status: 'LOW_STOCK',
    });
    expect((await movements(pen)).map((m) => m.type)).toEqual([
      'SAFETY_STOCK',
      'COUNT',
      'RETURN',
      'ADJUSTMENT',
      'RECEIPT',
    ]);
    await expectBalanced();

    const low = await call('get', '/inventory?status=LOW_STOCK').expect(200);
    expect(data<{ totalCount: number }>(low).totalCount).toBe(1);
    const none = await call('get', '/inventory?status=IN_STOCK').expect(200);
    expect(data<{ totalCount: number }>(none).totalCount).toBe(0);
  });

  it('refuses invalid adjustments and saves a list all or none', async () => {
    const [first, second] = [await item(5), await item(5)];
    await adjust(first, 'RECEIPT', -1).expect(400);
    await adjust(first, 'ADJUSTMENT', 0).expect(400);
    await adjust(first, 'COUNT', -1).expect(400);
    await adjust(999999, 'RECEIPT', 1).expect(404);

    const res = await call('post', '/inventory/adjustments', {
      items: [
        { variantId: first, type: 'RECEIPT', quantity: 4 },
        { variantId: second, type: 'ADJUSTMENT', quantity: -6 },
      ],
    }).expect(409);
    expect(code(res)).toBe('INSUFFICIENT_STOCK');
    expect((await stock(first)).onHandQty).toBe(5);
    expect((await stock(second)).onHandQty).toBe(5);
    await expectBalanced();
  });

  it('applies a repeated adjustment once', async () => {
    const pen = await item();
    const requestId = randomUUID();
    await adjust(pen, 'RECEIPT', 5, requestId).expect(200);
    await adjust(pen, 'RECEIPT', 5, requestId).expect(200);
    const other = await adjust(pen, 'RECEIPT', 6, requestId).expect(409);
    expect(code(other)).toBe('REQUEST_ID_CONFLICT');

    const raced = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => adjust(pen, 'RECEIPT', 2, raced)),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect((await stock(pen)).onHandQty).toBe(7);
    await expectBalanced();
  });

  it('keeps every adjustment when they race', async () => {
    const pen = await item(1);
    await Promise.all(
      Array.from({ length: 10 }, () => adjust(pen, 'RECEIPT', 1).expect(200)),
    );
    expect((await stock(pen)).onHandQty).toBe(11);
    await expectBalanced();
  });

  it('never oversells when buyers race for the last units', async () => {
    const pen = await item(5);
    await settings(pen, { safetyStockQty: 1 });

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => reserve(`race-${i}`, [[pen, 1]])),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(4);
    for (const result of results) {
      if (result.status === 'rejected') {
        expect(result.reason).toEqual(refused('INSUFFICIENT_STOCK'));
      }
    }
    expect(await stock(pen)).toMatchObject({
      reservedQty: 4,
      availableQty: 0,
      status: 'OUT_OF_STOCK',
    });
    await expectBalanced();
  });

  it('holds every item or none', async () => {
    const [pen, ink] = [await item(5), await item(1)];
    await expect(
      reserve('both', [
        [pen, 2],
        [ink, 2],
      ]),
    ).rejects.toEqual(refused('INSUFFICIENT_STOCK'));
    expect((await stock(pen)).reservedQty).toBe(0);
    expect(await movements(pen)).toHaveLength(1);

    // The reference was not used up by the failure.
    const held = await reserve('both', [
      [pen, 2],
      [ink, 1],
    ]);
    expect(held.status).toBe('PENDING');
    expect(held.items).toHaveLength(2);
  });

  it('does not deadlock when carts list items in opposite order', async () => {
    const [pen, ink] = [await item(10), await item(10)];
    const results = await Promise.allSettled(
      Array.from({ length: 16 }, (_, i) =>
        reserve(
          `cart-${i}`,
          i % 2
            ? [
                [pen, 1],
                [ink, 1],
              ]
            : [
                [ink, 1],
                [pen, 1],
              ],
        ),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect((await stock(pen)).reservedQty).toBe(10);
    expect((await stock(ink)).reservedQty).toBe(10);
    await expectBalanced();
  });

  it('reserves, releases, confirms and consumes only once', async () => {
    const pen = await item(10);
    const same = await Promise.all(
      Array.from({ length: 5 }, () => reserve('order-1', [[pen, 3]])),
    );
    expect(new Set(same.map((r) => r.reservationId)).size).toBe(1);
    expect((await stock(pen)).reservedQty).toBe(3);
    await expect(reserve('order-1', [[pen, 4]])).rejects.toEqual(
      refused('RESERVATION_CONFLICT'),
    );

    await reservations.confirm('order-1');
    expect((await reservations.confirm('order-1')).status).toBe('CONFIRMED');
    await Promise.all(
      Array.from({ length: 5 }, () => reservations.consume('order-1')),
    );
    expect(await stock(pen)).toMatchObject({ onHandQty: 7, reservedQty: 0 });
    await expect(reservations.release('order-1')).rejects.toEqual(
      refused('RESERVATION_CLOSED'),
    );

    await reserve('order-2', [[pen, 2]]);
    await Promise.all(
      Array.from({ length: 5 }, () => reservations.release('order-2')),
    );
    expect(await stock(pen)).toMatchObject({ onHandQty: 7, reservedQty: 0 });
    await expect(reservations.consume('order-2')).rejects.toEqual(
      refused('RESERVATION_CLOSED'),
    );
    await expect(reservations.release('nothing')).rejects.toEqual(
      refused('RESERVATION_NOT_FOUND'),
    );
    await expectBalanced();
  });

  it('either dispatches or cancels when the two race', async () => {
    const pen = await item(5);
    await reserve('order', [[pen, 2]]);
    const results = await Promise.allSettled([
      reservations.consume('order'),
      reservations.release('order'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect((await stock(pen)).reservedQty).toBe(0);
    await expectBalanced();
  });

  it('expires overdue holds, but not confirmed ones', async () => {
    const pen = await item(10);
    await reserve('fresh', [[pen, 1]], undefined, 3600);
    await reservations.confirm(
      (await reserve('placed', [[pen, 2]], undefined, 3600)).reference,
    );
    // Last, so the reservations above cannot clear it out of their way.
    await reserve('stale', [[pen, 4]], LONG_AGO);
    await store.db.execute(sql`
      update catalog.stock_reservations set expires_at = now() - interval '1 minute'
       where reference = 'fresh'`);

    await expect(reservations.confirm('fresh')).rejects.toEqual(
      refused('RESERVATION_CLOSED'),
    );
    await expect(reservations.consume('fresh')).rejects.toEqual(
      refused('RESERVATION_CLOSED'),
    );
    const runs = await Promise.all([
      reservations.expireOverdue(),
      reservations.expireOverdue(),
    ]);
    expect(runs[0].expired + runs[1].expired).toBe(2);
    expect((await stock(pen)).reservedQty).toBe(2);
    expect((await reservations.getByReference('placed')).status).toBe(
      'CONFIRMED',
    );
    // Releasing an expired hold changes nothing.
    expect((await reservations.release('stale')).status).toBe('EXPIRED');
    expect((await stock(pen)).reservedQty).toBe(2);
    await expectBalanced();
  });

  it('frees an overdue hold that is in the way of a sale', async () => {
    const pen = await item(1);
    await reserve('stale', [[pen, 1]], LONG_AGO);
    const held = await reserve('buyer', [[pen, 1]]);
    expect(held.status).toBe('PENDING');
    expect((await reservations.getByReference('stale')).status).toBe('EXPIRED');
    await expectBalanced();
  });

  it('backorders up to the limit and dispatches once restocked', async () => {
    const pen = await item(1);
    await settings(pen, { allowBackorder: true, backorderLimit: 2 });
    expect((await stock(pen)).status).toBe('IN_STOCK');

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => reserve(`b-${i}`, [[pen, 1]])),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(await stock(pen)).toMatchObject({
      availableQty: -2,
      status: 'OUT_OF_STOCK',
    });

    const held = results.flatMap((r) =>
      r.status === 'fulfilled' ? [r.value.reference] : [],
    );
    await reservations.consume(held[0]);
    await expect(reservations.consume(held[1])).rejects.toEqual(
      refused('INSUFFICIENT_STOCK'),
    );
    await adjust(pen, 'RECEIPT', 2).expect(200);
    await reservations.consume(held[1]);
    await reservations.consume(held[2]);
    expect(await stock(pen)).toMatchObject({ onHandQty: 0, reservedQty: 0 });
    await expectBalanced();
  });

  it('sells only what is on sale and keeps held variants', async () => {
    const pen = await item(3);
    await store.db
      .update(catalogProducts)
      .set({ status: 'DRAFT', publishedAt: null });
    await expect(reserve('draft', [[pen, 1]])).rejects.toEqual(
      refused('VARIANT_NOT_AVAILABLE'),
    );

    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() });
    await reserve('held', [[pen, 1]]);
    await store.db
      .update(catalogProducts)
      .set({ status: 'DRAFT', publishedAt: null });
    const path = `/products/${pen}/variants/${pen}`;
    const res = await call('delete', path).expect(409);
    expect(code(res)).toBe('VARIANT_HAS_RESERVATIONS');
    await reservations.release('held');
    await call('delete', path).expect(200);
  });

  it('never lets history be changed', async () => {
    await item(3);
    await expect(
      store.db.update(catalogInventoryMovements).set({ onHandDelta: 99 }),
    ).rejects.toThrow();
    await expect(store.db.delete(catalogInventoryMovements)).rejects.toThrow();
    await expect(
      store.db.update(catalogInventoryLevels).set({ onHandQty: -1 }),
    ).rejects.toThrow();
  });

  it('gives admins reservations to inspect and release', async () => {
    const pen = await item(5);
    const held = await reserve('web-1', [[pen, 2]]);
    const page = await call('get', '/reservations?status=PENDING').expect(200);
    expect(data<{ totalCount: number }>(page).totalCount).toBe(1);

    const path = `/reservations/${held.reservationId}`;
    await call('post', `${path}/release`).expect(200);
    await call('post', `${path}/release`).expect(200);
    expect((await stock(pen)).reservedQty).toBe(0);
    await call('get', '/reservations/999999').expect(404);
  });

  it('tells public code a status and no quantities', async () => {
    const [pen, ink] = [await item(3), await item()];
    const found = await store.app
      .get(InventoryService)
      .availability([pen, ink, 999999]);
    expect([...found]).toEqual(
      expect.arrayContaining([
        [pen, 'IN_STOCK'],
        [ink, 'OUT_OF_STOCK'],
      ]),
    );
    expect(found.size).toBe(2);
  });
});
