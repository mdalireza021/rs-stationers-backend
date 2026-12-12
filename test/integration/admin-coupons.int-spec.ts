import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { customers } from '../../src/database/schema/customer.js';
import { activityLog } from '../../src/database/schema/system.js';
import {
  catalogCategories,
  catalogInventoryLevels,
  catalogInventoryLocations,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { ok, TestApp } from './support/test-app.js';

const BASE = '/admin/coupons';

interface Coupon {
  id: string;
  code: string;
  status: string;
  usageCount: number;
  discountValue: string;
  products: { id: number; name: string }[];
  categories: { id: number; name: string }[];
  customers: { id: number; name: string; email: string }[];
  customerEligibility: string;
  updatedAt: string;
  archivedAt: string | null;
}

interface Page<T = Coupon> {
  items: T[];
  totalCount: number;
  totalPages: number;
}

const data = <T = Coupon>(res: { body: unknown }): T =>
  (res.body as { data: T }).data;
const failure = (res: { status: number; body: unknown }) => {
  const { code, errors } = res.body as { code?: string; errors?: string[] };
  return { status: res.status, code, errors };
};

/** `/api/v1/admin/coupons` over HTTP on PostgreSQL. */
describe('Admin coupons API', () => {
  let store: TestApp;
  let admin: string;
  let sequence = 0;
  /** A tk 200 pen in the "Pens" category. */
  let product: number;
  let category: number;

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path = '',
    body?: object,
    token: string | undefined = admin,
  ) => {
    const request = store.call(method, `${BASE}${path}`, { token });
    return body ? request.send(body) : request;
  };

  const customerId = async (n: number): Promise<number> => {
    const [row] = await store.db
      .select({ id: customers.customerId })
      .from(customers)
      .where(eq(customers.email, `customer${n}@example.com`));
    return row.id;
  };

  const form = (change: object = {}) => ({
    code: `CODE${++sequence}`,
    name: 'Ten percent',
    discountType: 'PERCENTAGE',
    discountValue: '10',
    ...change,
  });

  const create = async (change: object = {}): Promise<Coupon> =>
    data(await call('post', '', form(change)).expect(201));

  /** Customer `n` places an order of one pen with the code. */
  const buy = async (n: number, code: string) => {
    const token = await store.customer(n);
    await store
      .call('post', '/shoppingcart/items', { token })
      .send({ Data: { VariantId: product, Quantity: 1 } })
      .expect(ok);
    const res = await store
      .confirm(token, `admin-coupon-${++sequence}`, { CouponCode: code })
      .expect(ok);
    return {
      token,
      orderId: (res.body as { Data: { OrderId: number } }).Data.OrderId,
    };
  };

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

    product = category = ++sequence;
    const productId = randomUUID();
    const variantId = randomUUID();
    await store.db
      .insert(catalogCategories)
      .values({ code: category, name: 'Pens', slug: 'pens' });
    await store.db
      .insert(catalogProducts)
      .values({ id: productId, code: product, name: 'Pen', slug: 'pen' });
    await store.db.insert(catalogProductVariants).values({
      id: variantId,
      code: product,
      productId,
      sku: 'PEN',
      isDefault: true,
    });
    await store.db
      .insert(catalogVariantPrices)
      .values({ variantId, regularPrice: '200' });
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() })
      .where(eq(catalogProducts.id, productId));
    const [location] = await store.db.select().from(catalogInventoryLocations);
    await store.db
      .insert(catalogInventoryLevels)
      .values({ variantId, locationId: location.id, onHandQty: 100 });
  });

  it('refuses guests and customers on every route', async () => {
    const customer = await store.customer(1);
    const id = (await create()).id;
    const routes = [
      ['post', ''],
      ['get', ''],
      ['get', `/${id}`],
      ['patch', `/${id}`],
      ['patch', `/${id}/status`],
      ['delete', `/${id}`],
      ['get', `/${id}/redemptions`],
      ['get', `/${id}/statistics`],
    ] as const;

    for (const [method, path] of routes) {
      const guest = await store.call(method, `${BASE}${path}`, {});
      expect([401, 403]).toContain(guest.status);
      await call(method, path, undefined, customer).expect(403);
    }
  });

  describe('POST /', () => {
    it('creates a coupon with its restrictions and logs who did', async () => {
      await store.customer(1);
      const listed = { id: await customerId(1) };

      const created = await create({
        code: ' Eid25 ',
        applicabilityScope: 'SPECIFIC_PRODUCTS',
        productIds: [product],
        customerEligibility: 'SPECIFIC_CUSTOMERS',
        customerIds: [listed.id],
        startsAt: '2026-01-01',
        expiresAt: '2100-12-31',
        maximumDiscountAmount: '150',
        totalUsageLimit: 100,
        perCustomerUsageLimit: 1,
        firstOrderOnly: true,
        isPublic: true,
      });

      expect(created).toMatchObject({
        code: 'Eid25',
        isPublic: true,
        status: 'DRAFT',
        discountValue: '10.00',
        // A date alone is the whole day in Dhaka.
        startsAt: '2025-12-31T18:00:00.000Z',
        expiresAt: '2100-12-31T17:59:59.999Z',
        products: [{ id: product, name: 'Pen' }],
        customerEligibility: 'SPECIFIC_CUSTOMERS',
        customers: [
          {
            id: listed.id,
            name: 'Test Customer 1',
            email: 'customer1@example.com',
          },
        ],
      });
      expect(JSON.stringify(created)).not.toMatch(/password|token/i);
      const log = await store.db.select().from(activityLog);
      expect(log.map((entry) => entry.permission)).toContain('ManageCoupons');
    });

    it('lists every broken rule and unknown id', async () => {
      const rules = await call(
        'post',
        '',
        form({
          discountValue: '120',
          startsAt: '2026-02-01',
          expiresAt: '2026-01-01',
          totalUsageLimit: 1,
          perCustomerUsageLimit: 2,
        }),
      );
      expect(failure(rules)).toMatchObject({
        status: 422,
        code: 'COUPON_INVALID',
      });
      expect(failure(rules).errors).toHaveLength(3);

      const ids = await call(
        'post',
        '',
        form({
          applicabilityScope: 'SPECIFIC_CATEGORIES',
          categoryIds: [category, 999],
        }),
      );
      expect(failure(ids)).toMatchObject({
        status: 422,
        errors: ['categoryIds: there is no 999'],
      });
    });

    it.each<[string, object]>([
      ['a code with spaces', { code: 'AB C' }],
      ['no name', { name: ' ' }],
      ['an unknown type', { discountType: 'BOGOF' }],
      ['a number for money', { discountValue: 10 }],
      ['a limit of zero', { totalUsageLimit: 0 }],
      ['a bad date', { startsAt: '2026-02-30' }],
      ['stacking', { isStackable: true }],
      ['archiving at birth', { status: 'ARCHIVED' }],
      ['an unknown field', { usageCount: 5 }],
    ])('answers 400 for %s', async (_case, change) => {
      await call('post', '', form(change)).expect(400);
    });

    it('refuses a taken code, also when two arrive at once', async () => {
      await create({ code: 'TAKEN' });
      expect(
        failure(await call('post', '', form({ code: 'taken' }))),
      ).toMatchObject({ status: 409, code: 'COUPON_CODE_IN_USE' });

      const both = await Promise.all([
        call('post', '', form({ code: 'RACE' })),
        call('post', '', form({ code: 'race' })),
      ]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('refuses to create an active coupon that has ended', async () => {
      expect(
        failure(
          await call(
            'post',
            '',
            form({ status: 'ACTIVE', expiresAt: '2020-01-01' }),
          ),
        ),
      ).toMatchObject({ status: 422, code: 'COUPON_EXPIRED' });
    });
  });

  describe('GET /', () => {
    const codes = async (query: string) =>
      data<Page>(await call('get', `?${query}`).expect(200)).items.map(
        (coupon) => coupon.code,
      );

    it('pages, searches, filters and sorts', async () => {
      await create({ code: 'ALPHA', name: 'Summer', status: 'ACTIVE' });
      await create({ code: 'BETA', name: 'Winter %', expiresAt: '2020-01-01' });
      await create({
        code: 'GAMMA',
        name: 'Spring',
        discountType: 'FIXED_AMOUNT',
        startsAt: '2100-01-01',
      });

      const page = data<Page>(
        await call('get', '?pageSize=2&pageNumber=2').expect(200),
      );
      expect(page).toMatchObject({ totalCount: 3, totalPages: 2 });
      expect(page.items.map((c) => c.code)).toEqual(['ALPHA']);

      expect(await codes('search=alp')).toEqual(['ALPHA']);
      expect(await codes('search=winter')).toEqual(['BETA']);
      // A wildcard is only a character.
      expect(await codes('search=%25')).toEqual(['BETA']);
      expect(await codes('status=ACTIVE')).toEqual(['ALPHA']);
      expect(await codes('discountType=FIXED_AMOUNT')).toEqual(['GAMMA']);
      expect(await codes('validity=EXPIRED')).toEqual(['BETA']);
      expect(await codes('validity=UPCOMING')).toEqual(['GAMMA']);
      expect(await codes('validity=CURRENT')).toEqual(['ALPHA']);
      expect(await codes('sortBy=code&sortOrder=asc')).toEqual([
        'ALPHA',
        'BETA',
        'GAMMA',
      ]);
      await buy(1, 'ALPHA');
      expect((await codes('sortBy=usageCount'))[0]).toBe('ALPHA');
      await call('get', '?sortBy=password').expect(400);
    });
  });

  describe('GET /:id', () => {
    it('answers 404 for an unknown id and 400 for a malformed one', async () => {
      expect(failure(await call('get', `/${randomUUID()}`))).toMatchObject({
        status: 404,
        code: 'COUPON_NOT_FOUND',
      });
      await call('get', '/nope').expect(400);
    });
  });

  describe('PATCH /:id', () => {
    it('changes what is sent and keeps the rest', async () => {
      const coupon = await create({
        applicabilityScope: 'SPECIFIC_PRODUCTS',
        productIds: [product],
        totalUsageLimit: 5,
      });

      const renamed = data(
        await call('patch', `/${coupon.id}`, { name: 'New' }).expect(200),
      );
      expect(renamed).toMatchObject({
        name: 'New',
        totalUsageLimit: 5,
        products: [{ id: product }],
      });
      // A new scope drops the old list; null clears a limit.
      const moved = data(
        await call('patch', `/${coupon.id}`, {
          applicabilityScope: 'SPECIFIC_CATEGORIES',
          categoryIds: [category],
          totalUsageLimit: null,
        }).expect(200),
      );
      expect(moved).toMatchObject({
        products: [],
        categories: [{ id: category }],
        totalUsageLimit: null,
      });
      expect(Date.parse(moved.updatedAt)).toBeGreaterThan(
        Date.parse(coupon.updatedAt),
      );
    });

    it('opens a restricted coupon to all only when told to', async () => {
      const mine = await store.customer(1);
      expect(mine).toBeDefined();
      const listed = { id: await customerId(1) };
      const coupon = await create({
        customerEligibility: 'SPECIFIC_CUSTOMERS',
        customerIds: [listed.id],
      });

      expect(
        failure(await call('patch', `/${coupon.id}`, { customerIds: [] })),
      ).toMatchObject({ status: 422, code: 'COUPON_INVALID' });

      const opened = data(
        await call('patch', `/${coupon.id}`, {
          customerEligibility: 'ALL_CUSTOMERS',
        }).expect(200),
      );
      expect(opened.customers).toEqual([]);
    });

    it('locks the code and type of a used coupon and keeps old orders', async () => {
      const coupon = await create({ code: 'USED', status: 'ACTIVE' });
      await buy(1, 'USED');

      expect(
        failure(await call('patch', `/${coupon.id}`, { code: 'OTHER' })),
      ).toMatchObject({ status: 409, code: 'COUPON_FIELD_LOCKED' });
      expect(
        failure(
          await call('patch', `/${coupon.id}`, {
            discountType: 'FIXED_AMOUNT',
          }),
        ),
      ).toMatchObject({ status: 409, code: 'COUPON_FIELD_LOCKED' });
      // The same code in other letters is the same code.
      await call('patch', `/${coupon.id}`, {
        code: 'Used',
        discountValue: '90',
      }).expect(200);

      const history = data<Page<{ discountAmount: string }>>(
        await call('get', `/${coupon.id}/redemptions`).expect(200),
      );
      expect(history.items[0].discountAmount).toBe('20.00');
    });
  });

  describe('PATCH /:id/status', () => {
    it('switches a coupon on and off for checkout', async () => {
      const coupon = await create({ code: 'SWITCH' });
      const token = await store.customer(1);
      await store
        .call('post', '/shoppingcart/items', { token })
        .send({ Data: { VariantId: product, Quantity: 1 } })
        .expect(ok);
      const summary = () =>
        store.call('post', '/checkout/summary', { token }).send({
          Data: {
            ShippingAddressId: 1,
            PaymentMethod: 'Payments.CashOnDelivery',
            CouponCode: 'SWITCH',
          },
        });
      const set = async (status: string) =>
        data(
          await call('patch', `/${coupon.id}/status`, { status }).expect(200),
        ).status;

      await summary().expect(404);
      expect(await set('ACTIVE')).toBe('ACTIVE');
      await summary().expect(ok);
      expect(await set('INACTIVE')).toBe('INACTIVE');
      await summary().expect(422);
      await call('patch', `/${coupon.id}/status`, {
        status: 'ARCHIVED',
      }).expect(400);
    });

    it('will not activate an ended coupon', async () => {
      const coupon = await create({ expiresAt: '2020-01-01' });

      expect(
        failure(
          await call('patch', `/${coupon.id}/status`, { status: 'ACTIVE' }),
        ),
      ).toMatchObject({ status: 422, code: 'COUPON_EXPIRED' });
    });
  });

  describe('DELETE /:id', () => {
    it('archives, keeping history, and cannot be undone', async () => {
      const coupon = await create({ code: 'GONE', status: 'ACTIVE' });
      const { orderId } = await buy(1, 'GONE');

      const archived = data(await call('delete', `/${coupon.id}`).expect(200));
      expect(archived.status).toBe('ARCHIVED');
      expect(archived.archivedAt).not.toBeNull();
      await call('delete', `/${coupon.id}`).expect(200);

      for (const [path, body] of [
        [`/${coupon.id}`, { name: 'Back' }],
        [`/${coupon.id}/status`, { status: 'ACTIVE' }],
      ] as const) {
        expect(failure(await call('patch', path, body))).toMatchObject({
          status: 409,
          code: 'COUPON_ARCHIVED',
        });
      }
      expect(data<Page>(await call('get')).items).toEqual([]);
      expect(data<Page>(await call('get', '?status=ARCHIVED')).totalCount).toBe(
        1,
      );
      expect(
        failure(await call('post', '', form({ code: 'GONE' }))),
      ).toMatchObject({ code: 'COUPON_CODE_IN_USE' });
      // The order placed with it still ends its use.
      await store
        .call('post', `/admin/orders/${orderId}/cancel`, { token: admin })
        .expect(200);
      expect(
        data<{ released: number }>(
          await call('get', `/${coupon.id}/statistics`),
        ).released,
      ).toBe(1);
    });
  });

  describe('GET /:id/redemptions and /:id/statistics', () => {
    it('shows each use and the totals', async () => {
      const coupon = await create({
        code: 'STATS',
        status: 'ACTIVE',
        totalUsageLimit: 10,
      });
      const first = await buy(1, 'STATS');
      const second = await buy(2, 'STATS');
      await buy(3, 'STATS');
      await store
        .call('post', `/admin/orders/${first.orderId}/markpaid`, {
          token: admin,
        })
        .expect(200);
      await store
        .call('post', `/admin/orders/${second.orderId}/cancel`, {
          token: admin,
        })
        .expect(200);

      expect(
        data(await call('get', `/${coupon.id}/statistics`).expect(200)),
      ).toEqual({
        reserved: 1,
        redeemed: 1,
        released: 1,
        expired: 0,
        usageCount: 2,
        totalUsageLimit: 10,
        remainingUses: 8,
        customerCount: 2,
        redeemedDiscountTotal: '20.00',
        redeemedShippingDiscountTotal: '0.00',
        reservedDiscountTotal: '20.00',
        reservedShippingDiscountTotal: '0.00',
        lastRedeemedAt: expect.any(String) as string,
      });

      const paid = data<Page<object>>(
        await call('get', `/${coupon.id}/redemptions?status=REDEEMED`).expect(
          200,
        ),
      );
      expect(paid.totalCount).toBe(1);
      expect(paid.items[0]).toMatchObject({
        orderId: first.orderId,
        orderNumber: expect.stringContaining('RS-') as string,
        customer: { email: 'customer1@example.com', name: 'Test Customer 1' },
        status: 'REDEEMED',
        couponCode: 'STATS',
        discountAmount: '20.00',
        lines: [
          {
            productId: product,
            variantId: product,
            quantity: 1,
            lineSubtotal: '200.00',
            discountAmount: '20.00',
          },
        ],
      });
      expect(JSON.stringify(paid)).not.toMatch(/idempotency|password/i);
      expect(
        data<Page>(await call('get', `/${coupon.id}/redemptions?pageSize=2`)),
      ).toMatchObject({ totalCount: 3, totalPages: 2 });
      await call('get', `/${randomUUID()}/statistics`).expect(404);
    });
  });
});
