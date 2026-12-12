import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import {
  widgetZoneProducts,
  widgetZones,
} from '../../src/database/schema/widget-zone.js';
import { WidgetZoneAdminService } from '../../src/modules/widget-zone/widget-zone-admin.service.js';
import { TestApp } from './support/test-app.js';

const BASE = '/admin/widget-zones';

interface Zone {
  zoneId: number;
  name: string;
  systemName: string;
  description: string | null;
  isActive: boolean;
  isLive: boolean;
  displayOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  productCount: number;
  unavailableCount: number;
}

interface ZoneProduct {
  productId: number;
  name: string;
  status: string;
  position: number;
  isAvailable: boolean;
  assigned?: boolean;
}

interface Content {
  zone: Zone;
  products: ZoneProduct[];
}

interface Page<T> {
  items: T[];
  totalCount: number;
  totalPages: number;
  pageNumber: number;
  pageSize: number;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const failure = (res: { status: number; body: unknown }) => {
  const { code, errors } = res.body as { code?: string; errors?: string[] };
  return { status: res.status, code, errors };
};

/** `/api/v1/admin/widget-zones` over HTTP on PostgreSQL. */
describe('Admin widget zones API', () => {
  let store: TestApp;
  let admin: string;
  let sequence = 0;

  const call = (
    method: Method,
    path = '',
    body?: object,
    token: string | null = admin,
  ) => {
    const request = store.call(method, `${BASE}${path}`, {
      token: token ?? undefined,
    });
    return body ? request.send(body) : request;
  };

  const createZone = async (change: object = {}): Promise<Zone> =>
    data<Zone>(
      await call('post', '', {
        name: `Zone ${++sequence}`,
        ...change,
      }).expect(201),
    );

  /** A product with public id `code`; ACTIVE when sellable, else DRAFT. */
  const addProduct = async (
    code: number,
    { active = true, name = `Product ${code}` } = {},
  ): Promise<string> => {
    const id = randomUUID();
    await store.db
      .insert(catalogProducts)
      .values({ id, code, name, slug: `product-${code}` });
    if (active) {
      const variantId = randomUUID();
      await store.db.insert(catalogProductVariants).values({
        id: variantId,
        code,
        productId: id,
        sku: `SKU-${code}`,
        isDefault: true,
      });
      await store.db
        .insert(catalogVariantPrices)
        .values({ variantId, regularPrice: '100' });
      await store.db
        .update(catalogProducts)
        .set({ status: 'ACTIVE', publishedAt: new Date() })
        .where(eq(catalogProducts.id, id));
    }
    return id;
  };

  const codes = (items: { productId: number }[]) =>
    items.map((item) => item.productId);

  const stored = async (zoneId: number) =>
    (
      await store.db
        .select()
        .from(widgetZoneProducts)
        .where(eq(widgetZoneProducts.zoneId, zoneId))
    )
      .sort((a, b) => a.position - b.position)
      .map((row) => row.position);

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
    sequence = 0;
  });

  describe('security', () => {
    it('refuses guests (401) and customers without permission (403) on every route', async () => {
      const zone = await createZone();
      const customer = await store.customer(1);
      const routes: [Method, string, object?][] = [
        ['post', '', { name: 'X' }],
        ['get', ''],
        ['put', '/order', { zoneIds: [zone.zoneId] }],
        ['get', `/${zone.zoneId}`],
        ['patch', `/${zone.zoneId}`, { name: 'Y' }],
        ['patch', `/${zone.zoneId}/status`, { isActive: false }],
        ['delete', `/${zone.zoneId}`],
        ['get', `/${zone.zoneId}/products`],
        ['post', `/${zone.zoneId}/products`, { productIds: [1] }],
        ['put', `/${zone.zoneId}/products`, { productIds: [] }],
        ['delete', `/${zone.zoneId}/products`, { productIds: [1] }],
        ['put', `/${zone.zoneId}/products/order`, { productIds: [] }],
        ['get', `/${zone.zoneId}/product-candidates`],
        ['delete', `/${zone.zoneId}/products/1`],
        ['patch', `/${zone.zoneId}/products/1/position`, { position: 0 }],
      ];
      for (const [method, path, body] of routes) {
        const label = `${method} ${path}`;
        const guest = await call(method, path, body, null);
        expect([label, guest.status]).toEqual([label, 401]);
        const denied = await call(method, path, body, customer);
        expect([label, denied.status]).toEqual([label, 403]);
      }
      // Nothing changed.
      expect((await store.db.select().from(widgetZones)).length).toBe(1);
    });
  });

  describe('zones', () => {
    it('creates a zone, deriving its system name', async () => {
      const zone = data<Zone>(
        await call('post', '', {
          name: '  Featured Products ',
          description: 'Hand-picked',
        }).expect(201),
      );
      expect(zone).toMatchObject({
        name: 'Featured Products',
        systemName: 'featured-products',
        description: 'Hand-picked',
        isActive: true,
        isLive: true,
        displayOrder: 0,
        productCount: 0,
        unavailableCount: 0,
        startsAt: null,
        endsAt: null,
      });
      expect(zone.zoneId).toBeGreaterThan(0);
      // The same name again gets the next free system name... but the name is taken.
      const again = await call('post', '', { name: 'FEATURED products' });
      expect(failure(again)).toMatchObject({
        status: 409,
        code: 'WIDGET_ZONE_NAME_IN_USE',
      });
    });

    it('falls back to zone-<id> for a name without Latin letters', async () => {
      const zone = await createZone({ name: 'নতুন পণ্য' });
      expect(zone.systemName).toBe(`zone-${zone.zoneId}`);
    });

    it('refuses a taken system name and a bad one', async () => {
      await createZone({ name: 'One', systemName: 'trending' });
      expect(
        failure(
          await call('post', '', { name: 'Two', systemName: 'trending' }),
        ),
      ).toMatchObject({ status: 409, code: 'WIDGET_ZONE_KEY_IN_USE' });
      for (const systemName of ['Trending', 'a b', '-a', 'a--b']) {
        expect(
          (await call('post', '', { name: `N${systemName}`, systemName }))
            .status,
        ).toBe(400);
      }
    });

    it('validates the body', async () => {
      const bad = [
        {},
        { name: '' },
        { name: '   ' },
        { name: 'x'.repeat(101) },
        { name: 'A', unknown: 1 },
        { name: 'A', isActive: 'yes' },
        { name: 'A', displayOrder: -1 },
        {
          name: 'A',
          startsAt: '2026-12-02T00:00:00Z',
          endsAt: '2026-12-01T00:00:00Z',
        },
      ];
      for (const body of bad) {
        expect([
          JSON.stringify(body),
          (await call('post', '', body)).status,
        ]).toEqual([JSON.stringify(body), 400]);
      }
    });

    it('updates a zone and sends only what changes', async () => {
      const zone = await createZone({ name: 'Old', description: 'text' });
      const updated = data<Zone>(
        await call('patch', `/${zone.zoneId}`, {
          name: 'New',
          description: null,
          displayOrder: 5,
          startsAt: '2030-01-01T00:00:00Z',
        }).expect(200),
      );
      expect(updated).toMatchObject({
        name: 'New',
        systemName: zone.systemName,
        description: null,
        displayOrder: 5,
        startsAt: '2030-01-01T00:00:00.000Z',
        isLive: false,
      });
      // The window is checked against what is stored.
      expect(
        (
          await call('patch', `/${zone.zoneId}`, {
            endsAt: '2029-01-01T00:00:00Z',
          })
        ).status,
      ).toBe(400);
      expect(
        failure(await call('patch', '/9999', { name: 'x' })),
      ).toMatchObject({ status: 404, code: 'WIDGET_ZONE_NOT_FOUND' });
    });

    it('refuses a rename to a name or system name another zone has', async () => {
      await createZone({ name: 'Taken', systemName: 'taken' });
      const zone = await createZone({ name: 'Mine' });
      expect(
        failure(await call('patch', `/${zone.zoneId}`, { name: 'TAKEN' })),
      ).toMatchObject({ status: 409, code: 'WIDGET_ZONE_NAME_IN_USE' });
      expect(
        failure(
          await call('patch', `/${zone.zoneId}`, { systemName: 'taken' }),
        ),
      ).toMatchObject({ status: 409, code: 'WIDGET_ZONE_KEY_IN_USE' });
      // Renaming to its own name is fine.
      await call('patch', `/${zone.zoneId}`, { name: 'Mine' }).expect(200);
    });

    it('activates and deactivates, keeping the products', async () => {
      const zone = await createZone();
      await addProduct(1);
      await call('post', `/${zone.zoneId}/products`, {
        productIds: [1],
      }).expect(200);
      const off = data<Zone>(
        await call('patch', `/${zone.zoneId}/status`, {
          isActive: false,
        }).expect(200),
      );
      expect(off).toMatchObject({
        isActive: false,
        isLive: false,
        productCount: 1,
      });
      const on = data<Zone>(
        await call('patch', `/${zone.zoneId}/status`, {
          isActive: true,
        }).expect(200),
      );
      expect(on).toMatchObject({ isActive: true, isLive: true });
      // An inactive zone can still be managed.
      await call('patch', `/${zone.zoneId}/status`, { isActive: false });
      await call('put', `/${zone.zoneId}/products`, {
        productIds: [1],
      }).expect(200);
      expect((await call('patch', `/${zone.zoneId}/status`, {})).status).toBe(
        400,
      );
      expect(
        (await call('patch', '/9999/status', { isActive: true })).status,
      ).toBe(404);
    });

    it('lists with paging, search, filter and sorting', async () => {
      await createZone({ name: 'Bravo', displayOrder: 2 });
      const alpha = await createZone({ name: 'Alpha', displayOrder: 1 });
      await createZone({ name: 'Charlie', displayOrder: 3 });
      await call('patch', `/${alpha.zoneId}/status`, { isActive: false });

      const all = data<Page<Zone>>(await call('get', '').expect(200));
      expect(all.items.map((z) => z.name)).toEqual([
        'Alpha',
        'Bravo',
        'Charlie',
      ]);
      expect(all).toMatchObject({
        totalCount: 3,
        totalPages: 1,
        pageNumber: 1,
      });

      const byName = data<Page<Zone>>(
        await call('get', '?sortBy=name&sortOrder=desc').expect(200),
      );
      expect(byName.items.map((z) => z.name)).toEqual([
        'Charlie',
        'Bravo',
        'Alpha',
      ]);

      const paged = data<Page<Zone>>(
        await call('get', '?pageSize=2&pageNumber=2').expect(200),
      );
      expect(paged.items.map((z) => z.name)).toEqual(['Charlie']);
      expect(paged.totalPages).toBe(2);

      const active = data<Page<Zone>>(
        await call('get', '?isActive=true').expect(200),
      );
      expect(active.items.map((z) => z.name)).toEqual(['Bravo', 'Charlie']);
      const inactive = data<Page<Zone>>(
        await call('get', '?isActive=false').expect(200),
      );
      expect(inactive.items.map((z) => z.name)).toEqual(['Alpha']);

      const found = data<Page<Zone>>(
        await call('get', '?search=brav').expect(200),
      );
      expect(found.items.map((z) => z.name)).toEqual(['Bravo']);
      expect((await call('get', '?sortBy=bogus')).status).toBe(400);
      expect((await call('get', '?pageSize=0')).status).toBe(400);
    });

    it('gets one zone and reports 404 for an unknown or malformed id', async () => {
      const zone = await createZone();
      const got = data<Zone>(await call('get', `/${zone.zoneId}`).expect(200));
      expect(got.zoneId).toBe(zone.zoneId);
      expect(failure(await call('get', '/9999'))).toMatchObject({
        status: 404,
        code: 'WIDGET_ZONE_NOT_FOUND',
      });
      expect((await call('get', '/abc')).status).toBe(400);
      expect((await call('get', '/0')).status).toBe(400);
    });

    it('deletes a zone and its list but not the products', async () => {
      const zone = await createZone();
      await addProduct(1);
      await call('post', `/${zone.zoneId}/products`, {
        productIds: [1],
      }).expect(200);
      await call('delete', `/${zone.zoneId}`).expect(200);
      expect(await store.db.select().from(widgetZones)).toHaveLength(0);
      expect(await store.db.select().from(widgetZoneProducts)).toHaveLength(0);
      expect(await store.db.select().from(catalogProducts)).toHaveLength(1);
      expect((await call('delete', `/${zone.zoneId}`)).status).toBe(404);
    });

    it('reorders the zones', async () => {
      const a = await createZone({ name: 'A' });
      const b = await createZone({ name: 'B' });
      const c = await createZone({ name: 'C' });
      const ordered = data<Zone[]>(
        await call('put', '/order', {
          zoneIds: [c.zoneId, a.zoneId, b.zoneId],
        }).expect(200),
      );
      expect(ordered.map((z) => z.name)).toEqual(['C', 'A', 'B']);
      expect(ordered.map((z) => z.displayOrder)).toEqual([0, 1, 2]);
      for (const zoneIds of [
        [a.zoneId, b.zoneId],
        [a.zoneId, a.zoneId, b.zoneId, c.zoneId],
      ]) {
        expect((await call('put', '/order', { zoneIds })).status).toBe(400);
      }
      expect(
        failure(
          await call('put', '/order', { zoneIds: [a.zoneId, b.zoneId, 9999] }),
        ),
      ).toMatchObject({ status: 400, code: 'WIDGET_ZONE_ORDER_MISMATCH' });
    });
  });

  describe('products', () => {
    let zone: Zone;
    beforeEach(async () => {
      zone = await createZone();
      for (const code of [1, 2, 3, 4]) await addProduct(code);
    });

    const add = (productIds: number[], zoneId = zone.zoneId) =>
      call('post', `/${zoneId}/products`, { productIds });
    const list = async (zoneId = zone.zoneId) =>
      data<Page<ZoneProduct>>(
        await call('get', `/${zoneId}/products`).expect(200),
      );

    it('is empty for a new zone', async () => {
      expect(await list()).toMatchObject({
        items: [],
        totalCount: 0,
        totalPages: 0,
      });
    });

    it('assigns one product, then many in the order given', async () => {
      const first = data<Content>(await add([3]).expect(200));
      expect(codes(first.products)).toEqual([3]);
      expect(first.zone).toMatchObject({ productCount: 1 });
      const second = data<Content>(await add([1, 4, 2]).expect(200));
      expect(codes(second.products)).toEqual([3, 1, 4, 2]);
      expect(second.products.map((p) => p.position)).toEqual([0, 1, 2, 3]);
      expect(second.zone.productCount).toBe(4);
      expect(await stored(zone.zoneId)).toEqual([0, 1, 2, 3]);
      expect(second.products[0]).toMatchObject({
        name: 'Product 3',
        status: 'ACTIVE',
        isAvailable: true,
      });
    });

    it('refuses a product the zone has, changing nothing', async () => {
      await add([1, 2]).expect(200);
      const res = await add([3, 2]);
      expect(failure(res)).toMatchObject({
        status: 409,
        code: 'WIDGET_ZONE_PRODUCT_ALREADY_ASSIGNED',
      });
      expect(codes((await list()).items)).toEqual([1, 2]);
    });

    it('refuses a product listed twice and malformed lists', async () => {
      expect((await add([1, 1])).status).toBe(400);
      for (const productIds of [[], [0], [-1], [1.5], ['a'], 'x', undefined]) {
        expect(
          (await call('post', `/${zone.zoneId}/products`, { productIds }))
            .status,
        ).toBe(400);
      }
      expect(
        (await add(Array.from({ length: 101 }, (_, i) => i + 1))).status,
      ).toBe(400);
      expect(await list()).toMatchObject({ totalCount: 0 });
    });

    it('refuses unknown and deleted products, changing nothing', async () => {
      await store.db
        .update(catalogProducts)
        .set({ deletedAt: new Date() })
        .where(eq(catalogProducts.code, 4));
      const res = await add([1, 4, 999]);
      expect(failure(res)).toMatchObject({
        status: 404,
        code: 'WIDGET_ZONE_PRODUCT_NOT_FOUND',
      });
      expect(failure(res).errors).toHaveLength(2);
      expect(await list()).toMatchObject({ totalCount: 0 });
      expect((await add([1], 9999)).status).toBe(404);
    });

    it('accepts products that are not ACTIVE but flags them', async () => {
      await addProduct(5, { active: false });
      const content = data<Content>(await add([1, 5]).expect(200));
      expect(content.products[1]).toMatchObject({
        productId: 5,
        status: 'DRAFT',
        isAvailable: false,
      });
      expect(content.zone).toMatchObject({
        productCount: 2,
        unavailableCount: 1,
      });
    });

    it('hides deleted products and renumbers on the next change', async () => {
      await add([1, 2, 3]).expect(200);
      await store.db
        .update(catalogProducts)
        .set({ deletedAt: new Date() })
        .where(eq(catalogProducts.code, 2));
      expect(codes((await list()).items)).toEqual([1, 3]);
      expect((await list()).items.map((p) => p.position)).toEqual([0, 1]);
      expect(
        data<Zone>(await call('get', `/${zone.zoneId}`).expect(200))
          .productCount,
      ).toBe(2);
      await add([4]).expect(200);
      expect(await stored(zone.zoneId)).toEqual([0, 1, 2]);
    });

    it('removes products and closes the gaps', async () => {
      await add([1, 2, 3, 4]).expect(200);
      const one = data<Content>(
        await call('delete', `/${zone.zoneId}/products/2`).expect(200),
      );
      expect(codes(one.products)).toEqual([1, 3, 4]);
      const many = data<Content>(
        await call('delete', `/${zone.zoneId}/products`, {
          productIds: [4, 1],
        }).expect(200),
      );
      expect(codes(many.products)).toEqual([3]);
      expect(many.products[0].position).toBe(0);
      expect(await stored(zone.zoneId)).toEqual([0]);
    });

    it('refuses to remove what the zone does not hold, changing nothing', async () => {
      await add([1, 2]).expect(200);
      expect(
        failure(
          await call('delete', `/${zone.zoneId}/products`, {
            productIds: [1, 3],
          }),
        ),
      ).toMatchObject({
        status: 404,
        code: 'WIDGET_ZONE_PRODUCT_NOT_ASSIGNED',
      });
      expect(
        failure(await call('delete', `/${zone.zoneId}/products/3`)),
      ).toMatchObject({
        status: 404,
        code: 'WIDGET_ZONE_PRODUCT_NOT_ASSIGNED',
      });
      expect(codes((await list()).items)).toEqual([1, 2]);
    });

    it('replaces the whole list, and empties a zone with an empty list', async () => {
      await add([1, 2, 3]).expect(200);
      const before = (await list()).items.find(
        (p) => p.productId === 2,
      ) as ZoneProduct & { assignedAt: string };
      const replaced = data<Content>(
        await call('put', `/${zone.zoneId}/products`, {
          productIds: [4, 2],
        }).expect(200),
      );
      expect(codes(replaced.products)).toEqual([4, 2]);
      expect(await stored(zone.zoneId)).toEqual([0, 1]);
      // A product that stays keeps the date it was assigned.
      const kept = replaced.products.find(
        (p) => p.productId === 2,
      ) as ZoneProduct & { assignedAt: string };
      expect(kept.assignedAt).toBe(before.assignedAt);
      const empty = data<Content>(
        await call('put', `/${zone.zoneId}/products`, {
          productIds: [],
        }).expect(200),
      );
      expect(empty.products).toEqual([]);
      expect(empty.zone.productCount).toBe(0);
      expect(
        (
          await call('put', `/${zone.zoneId}/products`, {
            productIds: [1, 999],
          })
        ).status,
      ).toBe(404);
      expect(
        (await call('put', `/${zone.zoneId}/products`, { productIds: [1, 1] }))
          .status,
      ).toBe(400);
    });

    it('reorders, and refuses a list that is not exactly the zone', async () => {
      await add([1, 2, 3]).expect(200);
      const reordered = data<Content>(
        await call('put', `/${zone.zoneId}/products/order`, {
          productIds: [3, 1, 2],
        }).expect(200),
      );
      expect(codes(reordered.products)).toEqual([3, 1, 2]);
      expect(reordered.products.map((p) => p.position)).toEqual([0, 1, 2]);
      for (const productIds of [
        [3, 1],
        [3, 1, 2, 4],
        [3, 1, 4],
      ]) {
        expect(
          failure(
            await call('put', `/${zone.zoneId}/products/order`, { productIds }),
          ),
        ).toMatchObject({ status: 400, code: 'WIDGET_ZONE_ORDER_MISMATCH' });
      }
      expect(codes((await list()).items)).toEqual([3, 1, 2]);
    });

    it('moves one product', async () => {
      await add([1, 2, 3, 4]).expect(200);
      const move = async (productId: number, position: number) =>
        codes(
          data<Content>(
            await call(
              'patch',
              `/${zone.zoneId}/products/${productId}/position`,
              {
                position,
              },
            ).expect(200),
          ).products,
        );
      expect(await move(4, 0)).toEqual([4, 1, 2, 3]);
      expect(await move(4, 2)).toEqual([1, 2, 4, 3]);
      expect(await move(1, 99)).toEqual([2, 4, 3, 1]);
      expect(await stored(zone.zoneId)).toEqual([0, 1, 2, 3]);
      expect(
        (
          await call('patch', `/${zone.zoneId}/products/4/position`, {
            position: -1,
          })
        ).status,
      ).toBe(400);
      expect(
        failure(
          await call('patch', `/${zone.zoneId}/products/999/position`, {
            position: 0,
          }),
        ),
      ).toMatchObject({
        status: 404,
        code: 'WIDGET_ZONE_PRODUCT_NOT_ASSIGNED',
      });
    });

    it('keeps zones independent: a product may be in several, each with its own order', async () => {
      const other = await createZone();
      await add([1, 2, 3]).expect(200);
      await add([3, 1], other.zoneId).expect(200);
      await call('delete', `/${zone.zoneId}/products/1`).expect(200);
      expect(codes((await list()).items)).toEqual([2, 3]);
      expect(codes((await list(other.zoneId)).items)).toEqual([3, 1]);
      await call('put', `/${zone.zoneId}/products/order`, {
        productIds: [3, 2],
      }).expect(200);
      expect(codes((await list(other.zoneId)).items)).toEqual([3, 1]);
    });

    it('pages the products of a zone', async () => {
      await add([1, 2, 3, 4]).expect(200);
      const page = data<Page<ZoneProduct>>(
        await call(
          'get',
          `/${zone.zoneId}/products?pageSize=2&pageNumber=2`,
        ).expect(200),
      );
      expect(codes(page.items)).toEqual([3, 4]);
      expect(page.items.map((p) => p.position)).toEqual([2, 3]);
      expect(page).toMatchObject({ totalCount: 4, totalPages: 2 });
    });

    it('holds at most 100 products', async () => {
      const rows = Array.from({ length: 100 }, (_, i) => ({
        id: randomUUID(),
        code: 1000 + i,
        name: `Bulk ${i}`,
        slug: `bulk-${i}`,
      }));
      await store.db.insert(catalogProducts).values(rows);
      await call('put', `/${zone.zoneId}/products`, {
        productIds: rows.map((r) => r.code),
      }).expect(200);
      expect(failure(await add([1]))).toMatchObject({
        status: 409,
        code: 'WIDGET_ZONE_FULL',
      });
      expect((await list()).totalCount).toBe(100);
    });

    it('keeps positions whole when requests race for one zone', async () => {
      const others = [5, 6, 7, 8, 9, 10];
      for (const code of others) await addProduct(code);
      const results = await Promise.all(
        [...others, 1, 2].map((code) => add([code])),
      );
      expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));
      const { items } = await list();
      expect(items).toHaveLength(8);
      expect(new Set(codes(items)).size).toBe(8);
      expect(await stored(zone.zoneId)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it('adds and removes at the same time without losing either', async () => {
      await add([1, 2]).expect(200);
      const [a, b] = await Promise.all([
        add([3]),
        call('delete', `/${zone.zoneId}/products/1`),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect([...codes((await list()).items)].sort()).toEqual([2, 3]);
      expect(await stored(zone.zoneId)).toEqual([0, 1]);
    });
  });

  describe('product candidates', () => {
    it('searches products and marks the ones the zone holds', async () => {
      const zone = await createZone();
      await addProduct(1, { name: 'Blue pen' });
      await addProduct(2, { name: 'Red pen' });
      await addProduct(3, { name: 'Notebook' });
      await addProduct(4, { name: 'Draft pen', active: false });
      await call('post', `/${zone.zoneId}/products`, {
        productIds: [2],
      }).expect(200);
      await store.db
        .update(catalogProducts)
        .set({ deletedAt: new Date() })
        .where(eq(catalogProducts.code, 1));

      const found = data<Page<ZoneProduct>>(
        await call(
          'get',
          `/${zone.zoneId}/product-candidates?search=pen&sortBy=name&sortOrder=asc`,
        ).expect(200),
      );
      expect(found.items.map((p) => [p.productId, p.assigned])).toEqual([
        [4, false],
        [2, true],
      ]);
      const active = data<Page<ZoneProduct>>(
        await call(
          'get',
          `/${zone.zoneId}/product-candidates?status=ACTIVE&pageSize=1`,
        ).expect(200),
      );
      expect(active).toMatchObject({ totalCount: 2, totalPages: 2 });
      expect(
        (await call('get', `/${zone.zoneId}/product-candidates?status=BOGUS`))
          .status,
      ).toBe(400);
      expect((await call('get', '/9999/product-candidates')).status).toBe(404);
    });
  });

  describe('starter zones', () => {
    it('adds the missing ones once and leaves existing zones alone', async () => {
      await createZone({ name: 'best sellers', systemName: 'my-bests' });
      const seeder = store.app.get(WidgetZoneAdminService);
      const added = await seeder.insertMissingDefaults();
      expect(added).toEqual([
        'featured-products',
        'trending-products',
        'recommended-products',
        'new-arrivals',
        'special-offers',
      ]);
      expect(await seeder.insertMissingDefaults()).toEqual([]);
      const zones = data<Page<Zone>>(await call('get', '').expect(200));
      expect(zones.totalCount).toBe(6);
    });
  });

  describe('storefront read', () => {
    const read = (path: string) =>
      store.call('get', `/storefront/widget-zones${path}`);
    const items = (res: { body: unknown }) =>
      (
        res.body as {
          Data: {
            Items: { ProductId: number }[];
            Zone: { SystemName: string };
          };
        }
      ).Data.Items.map((item) => item.ProductId);

    it('serves a live zone in the order the owner chose, and only products customers can buy', async () => {
      const zone = await createZone({ name: 'Trending' });
      for (const code of [1, 2, 3]) await addProduct(code);
      await addProduct(4, { active: false });
      await call('put', `/${zone.zoneId}/products`, {
        productIds: [3, 4, 1, 2],
      }).expect(200);
      // Not public until the products are; a deleted one drops out too.
      await store.db
        .update(catalogProducts)
        .set({ deletedAt: new Date() })
        .where(eq(catalogProducts.code, 2));

      const res = await read('/trending/products').expect(200);
      expect(items(res)).toEqual([3, 1]);
      expect(
        (
          res.body as {
            Data: { Zone: { SystemName: string }; TotalCount: number };
          }
        ).Data,
      ).toMatchObject({ Zone: { SystemName: 'trending' }, TotalCount: 2 });
      expect(res.headers['cache-control']).toContain('max-age=60');

      await call('put', `/${zone.zoneId}/products/order`, {
        productIds: [1, 4, 3],
      }).expect(200);
      expect(items(await read('/trending/products').expect(200))).toEqual([
        1, 3,
      ]);

      const paged = await read(
        '/trending/products?PageSize=1&PageNumber=2',
      ).expect(200);
      expect(items(paged)).toEqual([3]);
    });

    it('does not serve an inactive zone, one outside its dates, or an unknown one', async () => {
      const off = await createZone({ name: 'Off', isActive: false });
      await createZone({
        name: 'Later',
        startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
      await createZone({
        name: 'Over',
        startsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() - 86_400_000).toISOString(),
      });
      await createZone({ name: 'Now' });
      for (const name of ['off', 'later', 'over', 'nope']) {
        const res = await read(`/${name}/products`);
        expect([name, res.status]).toEqual([name, 404]);
        expect((res.body as { ErrorList: string[] }).ErrorList).toBeDefined();
      }
      const listed = await read('').expect(200);
      expect(
        (
          listed.body as { Data: { Items: { SystemName: string }[] } }
        ).Data.Items.map((zone) => zone.SystemName),
      ).toEqual(['now']);

      // Switching it on makes it public.
      await call('patch', `/${off.zoneId}/status`, { isActive: true }).expect(
        200,
      );
      await read('/off/products').expect(200);
    });

    it('serves an empty zone as an empty page and works for guests', async () => {
      await createZone({ name: 'Empty' });
      const res = await read('/empty/products').expect(200);
      expect(items(res)).toEqual([]);
    });
  });

  describe('existing APIs', () => {
    it('leaves the product list and detail working', async () => {
      await addProduct(1, { name: 'Pen' });
      const list = await store
        .call('get', '/admin/catalog/products', { token: admin })
        .expect(200);
      expect(
        codes((list.body as { data: Page<ZoneProduct> }).data.items),
      ).toEqual([1]);
      await store
        .call('get', '/admin/catalog/products/1', { token: admin })
        .expect(200);
    });
  });
});
