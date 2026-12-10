import { asc, count, eq, sql } from 'drizzle-orm';
import { products } from '../../src/database/schema/catalog.js';
import { cities, districts } from '../../src/database/schema/directory.js';
import { orders } from '../../src/database/schema/order.js';
import {
  districtShippingMethods,
  shippingMethods,
  shippingPriceHistory,
} from '../../src/database/schema/shipping.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../src/database/id-sequence.service.js';
import { ShippingQuoteService } from '../../src/modules/order/shipping-quote.service.js';
import { SettingsRepository } from '../../src/modules/settings/settings.repository.js';
import { DEFAULT_STORE_SETTINGS } from '../../src/modules/settings/store-settings.js';
import { applyShippingSeed } from '../../src/scripts/shipping-seed.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { DHAKA, MIRPUR, ok, statuses, TestApp } from './support/test-app.js';

const ERASER = 1003;
const CHATTOGRAM = 10;
/** An area of Chattogram. */
const AGRABAD = 500;

interface Method {
  shippingMethodId: number;
  charge: number;
  priceVersion: number;
}

describe('District shipping against PostgreSQL', () => {
  let store: TestApp;
  let admin: string;
  let shopper: string;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    // Dhaka (with Mirpur) delivered by method 1 at 60.
    await store.seedStore();
    await store.db.insert(districts).values({
      districtId: CHATTOGRAM,
      name: 'Chattogram',
    });
    await store.db.insert(cities).values({
      cityId: AGRABAD,
      districtId: CHATTOGRAM,
      name: 'Agrabad',
    });
    await store.insertProducts(eraser());
    admin = await store.admin(9);
    shopper = await store.customer(1);
    await store.addToCart(shopper, ERASER, 2).expect(ok);
  });

  const asAdmin = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) => {
    const req = store.call(method, `/admin/shipping${path}`, { token: admin });
    return body === undefined ? req : req.send(body);
  };
  const createMethod = async (name: string, charge: number) => {
    const res = await asAdmin('post', '/methods', { name, charge }).expect(201);
    return (res.body as { data: Method }).data.shippingMethodId;
  };
  const assign = (methodId: number, districtIds: number[]) =>
    asAdmin('put', `/methods/${methodId}/districts`, { districtIds });
  const setCharge = (methodId: number, charge: number) =>
    asAdmin('put', `/methods/${methodId}/charge`, { charge });
  const summary = (change: object = {}) =>
    store.call('post', '/checkout/summary', { token: shopper }).send({
      Data: {
        ShippingAddressId: 1,
        PaymentMethod: 'Payments.CashOnDelivery',
        ...change,
      },
    });
  const orderCount = async () =>
    (await store.db.select({ value: count() }).from(orders))[0].value;
  const stock = async () =>
    (
      await store.db
        .select({ value: products.stockQuantity })
        .from(products)
        .where(eq(products.productId, ERASER))
    )[0].value;
  const history = (methodId: number) =>
    store.db
      .select()
      .from(shippingPriceHistory)
      .where(eq(shippingPriceHistory.shippingMethodId, methodId))
      .orderBy(asc(shippingPriceHistory.priceVersion));
  const methodRow = async (methodId: number) =>
    (
      await store.db
        .select()
        .from(shippingMethods)
        .where(eq(shippingMethods.shippingMethodId, methodId))
    )[0];
  const newAddress = (change: object) =>
    store.call('post', '/customer/addresses', { token: shopper }).send({
      Data: {
        FullName: 'Test Customer 1',
        Phone: '+8801700000001',
        DistrictId: CHATTOGRAM,
        AreaId: AGRABAD,
        StreetAddress: 'Road 3',
        ZipPostalCode: '4000',
        ...change,
      },
    });

  describe('database constraints', () => {
    /** The SQLSTATE a statement fails with. */
    const refusal = async (statement: ReturnType<typeof sql>) => {
      try {
        await store.db.execute(statement);
      } catch (error) {
        const { code, cause } = error as {
          code?: string;
          cause?: { code?: string };
        };
        return code ?? cause?.code;
      }
      return 'accepted';
    };
    const UNIQUE = '23505';
    const FOREIGN_KEY = '23503';
    const CHECK = '23514';
    const RESTRICT = '23001';

    it.each([
      [
        'a second method for a district',
        sql`insert into district_shipping_methods (district_id, shipping_method_id) values (${DHAKA}, 1)`,
        [UNIQUE],
      ],
      [
        'a mapping to a method that does not exist',
        sql`insert into district_shipping_methods (district_id, shipping_method_id) values (${CHATTOGRAM}, 999)`,
        [FOREIGN_KEY],
      ],
      [
        'a mapping of a district that does not exist',
        sql`insert into district_shipping_methods (district_id, shipping_method_id) values (999, 1)`,
        [FOREIGN_KEY],
      ],
      [
        'a negative charge',
        sql`update shipping_methods set charge = -0.01`,
        [CHECK],
      ],
      [
        'a negative charge in the history',
        sql`insert into shipping_price_history (shipping_method_id, price_version, charge) values (1, 7, -1)`,
        [CHECK],
      ],
      [
        'a second name differing in case',
        sql`insert into shipping_methods (shipping_method_id, name) values (50, 'STANDARD DELIVERY')`,
        [UNIQUE],
      ],
      [
        'deleting a mapped method',
        sql`delete from shipping_methods where shipping_method_id = 1`,
        [FOREIGN_KEY, RESTRICT],
      ],
      [
        'deleting a mapped district',
        sql`delete from districts where district_id = ${DHAKA}`,
        [FOREIGN_KEY, RESTRICT],
      ],
    ])('refuses %s', async (_what, statement, codes) => {
      expect(codes).toContain(await refusal(statement));
    });

    it('keeps one history row per price version', async () => {
      const insert = sql`insert into shipping_price_history (shipping_method_id, price_version, charge) values (1, 7, 1)`;
      expect(await refusal(insert)).toBe('accepted');
      expect(await refusal(insert)).toBe(UNIQUE);
    });
  });

  describe('business rules', () => {
    it('allows a zero charge and refuses a negative one', async () => {
      await setCharge(1, -1).expect(400);
      await setCharge(1, 0).expect(200);

      const res = await summary().expect(ok);
      expect(res.body).toMatchObject({ Data: { Shipping: 0, OrderTotal: 30 } });
      await store.confirm(shopper, 'order-key-zero').expect(ok);
    });

    it('moves a district to another method, never giving it two', async () => {
      const outside = await createMethod('Outside Dhaka', 150);

      await assign(outside, [DHAKA, CHATTOGRAM]).expect(200);

      expect(
        await store.db.select().from(districtShippingMethods),
      ).toHaveLength(2);
      const res = await summary().expect(ok);
      expect(res.body).toMatchObject({
        Data: { ShippingMethodName: 'Outside Dhaka', Shipping: 150 },
      });
    });

    it('archives a method only once it has no districts', async () => {
      await asAdmin('patch', '/methods/1/status', { active: false }).expect(
        200,
      );
      await asAdmin('delete', '/methods/1').expect(409);
      await asAdmin('delete', `/districts/${DHAKA}`).expect(200);
      await asAdmin('delete', '/methods/1').expect(200);

      expect(await methodRow(1)).toMatchObject({ active: false });
      expect((await methodRow(1)).archivedAt).toBeInstanceOf(Date);
      await assign(1, [DHAKA]).expect(409);
      // The name is free again.
      await createMethod('Standard delivery', 70);
    });

    it('keeps every charge a method has had', async () => {
      const id = await createMethod('Outside Dhaka', 150);
      await setCharge(id, 170).expect(200);
      await setCharge(id, 170).expect(200);
      await setCharge(id, 150).expect(200);

      expect(await history(id)).toMatchObject([
        { priceVersion: 1, previousCharge: null, charge: 150 },
        { priceVersion: 2, previousCharge: 150, charge: 170 },
        { priceVersion: 3, previousCharge: 170, charge: 150 },
      ]);
      expect((await history(id))[1].changedByCustomerId).not.toBeNull();
    });
  });

  describe('checkout', () => {
    const refused = async (status: number, code: string) => {
      const res = await summary().expect(status);
      expect(res.body).toMatchObject({ Data: null, ErrorCode: code });
    };

    it('is blocked by a missing or inactive method, district or area', async () => {
      await asAdmin('patch', '/methods/1/status', { active: false }).expect(
        200,
      );
      await refused(422, 'SHIPPING_METHOD_INACTIVE');
      await asAdmin('delete', `/districts/${DHAKA}`).expect(200);
      await refused(422, 'SHIPPING_NOT_CONFIGURED');
      await store.db
        .update(cities)
        .set({ published: false })
        .where(eq(cities.cityId, MIRPUR));
      await refused(422, 'AREA_INACTIVE');
      await store.db
        .update(districts)
        .set({ published: false })
        .where(eq(districts.districtId, DHAKA));
      await refused(422, 'DISTRICT_INACTIVE');
      expect(await orderCount()).toBe(0);
    });

    it('rejects an area of another district', async () => {
      const res = await store
        .call('post', '/checkout/shipping-quote', { token: shopper })
        .send({
          Data: {
            ShippingAddress: {
              FullName: 'A',
              Phone: '+8801700000001',
              DistrictId: DHAKA,
              AreaId: AGRABAD,
              StreetAddress: 'Road 3',
            },
          },
        })
        .expect(422);
      expect(res.body).toMatchObject({ ErrorCode: 'INVALID_DISTRICT_AREA' });
    });

    it('recalculates for another address, and refuses the old quote', async () => {
      const outside = await createMethod('Outside Dhaka', 150);
      await assign(outside, [CHATTOGRAM]).expect(200);
      await newAddress({}).expect(ok);
      const dhakaQuote = await store.quote(shopper, 1);

      const res = await summary({ ShippingAddressId: 2 }).expect(ok);
      expect(res.body).toMatchObject({ Data: { Shipping: 150 } });
      const confirm = await store.confirm(shopper, 'order-key-move', {
        ShippingAddressId: 2,
        ShippingQuote: dhakaQuote,
      });

      expect(confirm.status).toBe(409);
      expect(confirm.body).toMatchObject({
        ErrorCode: 'SHIPPING_METHOD_CHANGED',
        Data: { Shipping: 150 },
      });
      expect(await orderCount()).toBe(0);
    });

    it("refuses an expired quote and another customer's", async () => {
      const { Data } = (await summary().expect(ok)).body as {
        Data: { ShippingQuote: string };
      };
      const quotes = store.app.get(ShippingQuoteService, { strict: false });
      const old = quotes.sign(
        'customer:2',
        {
          shippingMethodId: 1,
          name: 'Standard delivery',
          description: null,
          charge: 60,
          priceVersion: 1,
        },
        new Date(Date.now() - 16 * 60 * 1000),
      ).token;

      const expired = await store.confirm(shopper, 'order-key-old', {
        ShippingQuote: old,
      });
      expect(expired.status).toBe(409);
      expect(expired.body).toMatchObject({
        ErrorCode: 'SHIPPING_QUOTE_EXPIRED',
      });
      const other = await store.customer(2);
      await store.addToCart(other, ERASER, 1).expect(ok);
      const stolen = await store.confirm(other, 'order-key-other', {
        ShippingQuote: Data.ShippingQuote,
      });
      expect(stolen.status).toBe(400);
      expect(stolen.body).toMatchObject({
        ErrorCode: 'SHIPPING_QUOTE_INVALID',
      });
      expect(await orderCount()).toBe(0);
    });

    it('keeps free delivery over the store amount', async () => {
      await store.app.get(SettingsRepository, { strict: false }).saveSettings({
        ...DEFAULT_STORE_SETTINGS,
        freeShippingOverAmount: 30,
      });

      await store.confirm(shopper, 'order-key-free').expect(ok);

      const [order] = await store.db.select().from(orders);
      expect(order).toMatchObject({
        orderShipping: 0,
        shippingBaseCharge: 60,
        shippingPriceVersion: 1,
        shippingMethodName: 'Standard delivery',
        orderTotal: 30,
      });
    });

    it('places one order for repeated confirmations, even with new quotes', async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          store.confirm(shopper, 'order-key-double'),
        ),
      );
      await setCharge(1, 99).expect(200);
      const retry = await store.confirm(shopper, 'order-key-double');

      expect(responses.map((r) => r.status)).toEqual(Array(5).fill(200));
      expect(retry.status).toBe(200);
      expect(await orderCount()).toBe(1);
      expect(await stock()).toBe(498);
    });
  });

  describe('placed orders', () => {
    it('never change when shipping or addresses do', async () => {
      await store.confirm(shopper, 'order-key-history').expect(ok);
      const mine = () =>
        store.call('get', '/order/1', { token: shopper }).expect(ok);
      const theirs = () =>
        store.call('get', '/admin/orders/1', { token: admin }).expect(ok);
      const before = (await mine()).body as object;
      const adminBefore = (await theirs()).body as { data: object };

      await setCharge(1, 500).expect(200);
      await asAdmin('put', '/methods/1', { name: 'Renamed' }).expect(200);
      const outside = await createMethod('Outside Dhaka', 150);
      await assign(outside, [DHAKA]).expect(200);
      await asAdmin('delete', '/methods/1').expect(200);
      await store
        .call('put', '/customer/addresses/1', { token: shopper })
        .send({
          Data: {
            FullName: 'Someone Else',
            Phone: '+8801700000009',
            DistrictId: CHATTOGRAM,
            AreaId: AGRABAD,
            StreetAddress: 'Elsewhere',
            ZipPostalCode: '4000',
          },
        })
        .expect(ok);
      await store.db
        .update(districts)
        .set({ name: 'Dacca' })
        .where(eq(districts.districtId, DHAKA));

      expect((await mine()).body).toEqual(before);
      expect(((await theirs()).body as { data: object }).data).toEqual(
        adminBefore.data,
      );
    });

    it('are re-priced only when an administrator asks', async () => {
      await store.confirm(shopper, 'order-key-edit').expect(ok);
      const outside = await createMethod('Outside Dhaka', 150);
      await assign(outside, [CHATTOGRAM]).expect(200);
      const read = async () =>
        (
          (
            await store
              .call('get', '/admin/orders/1', { token: admin })
              .expect(ok)
          ).body as { data: { updatedAt: string } }
        ).data;
      const move = async (change: object) =>
        store
          .call('put', '/admin/orders/1/addresses', { token: admin })
          .send({
            updatedAt: (await read()).updatedAt,
            shippingAddress: {
              fullName: 'Sam Roy',
              phone: '+8801800000000',
              districtId: CHATTOGRAM,
              cityId: AGRABAD,
              streetAddress: 'Road 3',
              zipPostalCode: '4000',
            },
            ...change,
          })
          .expect(ok);

      await move({});
      expect(await read()).toMatchObject({
        shippingMethodName: 'Standard delivery',
        orderShipping: 60,
      });
      await move({ recalculateShipping: true });
      expect(await read()).toMatchObject({
        shippingMethodName: 'Outside Dhaka',
        orderShipping: 150,
        orderTotal: 180,
      });
    });
  });

  describe('concurrency', () => {
    it('numbers every charge change made at once', async () => {
      const codes = await statuses(
        [70, 80, 90, 100, 110].map((charge) => setCharge(1, charge)),
      );

      expect(codes).toEqual(Array(5).fill(200));
      const rows = await history(1);
      // Version 1 was inserted by the seed without history.
      expect(rows.map((r) => r.priceVersion)).toEqual([2, 3, 4, 5, 6]);
      rows.slice(1).forEach((row, i) => {
        expect(row.previousCharge).toBe(rows[i].charge);
      });
      expect(await methodRow(1)).toMatchObject({
        priceVersion: 6,
        charge: rows[4].charge,
      });
    });

    it('lets only one of two changes from the same version through', async () => {
      const change = (charge: number) =>
        asAdmin('put', '/methods/1/charge', {
          charge,
          expectedPriceVersion: 1,
        });

      expect(await statuses([change(70), change(80)])).toEqual([200, 409]);
      expect(await history(1)).toHaveLength(1);
    });

    it('leaves one method per district when assignments race', async () => {
      const a = await createMethod('A', 1);
      const b = await createMethod('B', 2);

      const codes = await statuses([
        assign(a, [DHAKA, CHATTOGRAM]),
        assign(b, [CHATTOGRAM, DHAKA]),
        assign(a, [CHATTOGRAM]),
      ]);

      expect(codes).toEqual([200, 200, 200]);
      expect(
        await store.db.select().from(districtShippingMethods),
      ).toHaveLength(2);
    });

    it('never leaves an archived method with districts', async () => {
      for (let i = 0; i < 5; i++) {
        const id = await createMethod(`Race ${i}`, 1);
        await Promise.all([
          assign(id, [CHATTOGRAM]),
          asAdmin('delete', `/methods/${id}`),
        ]);
        const method = await methodRow(id);
        const mapped = (
          await store.db.select().from(districtShippingMethods)
        ).some((m) => m.shippingMethodId === id);
        expect(method.archivedAt !== null && mapped).toBe(false);
      }
    });

    it('refuses an order whose charge changes while it is being placed', async () => {
      const quote = await store.quote(shopper);
      let confirmation: ReturnType<TestApp['confirm']> | undefined;

      // Hold the method as a charge change does, until the order waits on it.
      await store.db.transaction(async (tx) => {
        await tx
          .update(shippingMethods)
          .set({ charge: 90, priceVersion: 2 })
          .where(eq(shippingMethods.shippingMethodId, 1));
        confirmation = store.confirm(shopper, 'order-key-race', {
          ShippingQuote: quote,
        });
        await vi.waitFor(
          async () => {
            const waiting = (await store.db.execute(
              sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
            )) as {
              rows: unknown[];
            };
            expect(waiting.rows.length).toBeGreaterThan(0);
          },
          { timeout: 10_000, interval: 20 },
        );
      });
      const res = await confirmation!;

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ ErrorCode: 'SHIPPING_PRICE_CHANGED' });
      expect(await orderCount()).toBe(0);
      expect(await stock()).toBe(500);
      expect(await store.cartQuantities(shopper)).toEqual({ [ERASER]: 2 });
    });

    it('saves each racing order with the charge of its own version', async () => {
      const shoppers = [shopper];
      for (let n = 2; n <= 6; n++) {
        const token = await store.customer(n);
        await store.addToCart(token, ERASER, 1).expect(ok);
        shoppers.push(token);
      }

      const [responses] = await Promise.all([
        Promise.all(
          shoppers.map((token, i) =>
            store.confirm(token, `order-key-many-${i}`),
          ),
        ),
        setCharge(1, 75).expect(200),
      ]);

      for (const res of responses) expect([200, 409]).toContain(res.status);
      for (const order of await store.db.select().from(orders)) {
        expect(order.orderShipping).toBe(
          order.shippingPriceVersion === 1 ? 60 : 75,
        );
      }
    });
  });

  describe('seeding', () => {
    it('adds the starter methods and mappings once, changing nothing after', async () => {
      await store.db.delete(districtShippingMethods);
      const ids = store.app.get(IdSequenceService);
      await ids.ensureAtLeast(ID_SEQUENCES.SHIPPING_METHOD, 1);

      expect(await applyShippingSeed(store.db, ids)).toEqual({
        created: 2,
        mapped: 2,
      });
      const [inside] = await store.db
        .select()
        .from(shippingMethods)
        .where(eq(shippingMethods.name, 'Inside Dhaka'));
      expect(inside.charge).toBe(80);
      await setCharge(inside.shippingMethodId, 85).expect(200);

      expect(await applyShippingSeed(store.db, ids)).toEqual({
        created: 0,
        mapped: 0,
      });
      expect((await methodRow(inside.shippingMethodId)).charge).toBe(85);
    });
  });
});
