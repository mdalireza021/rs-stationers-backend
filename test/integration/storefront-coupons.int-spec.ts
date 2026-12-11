import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { cartStates } from '../../src/database/schema/cart.js';
import {
  couponCustomers,
  couponRedemptions,
  coupons,
} from '../../src/database/schema/coupon.js';
import { customers } from '../../src/database/schema/customer.js';
import {
  catalogInventoryLevels,
  catalogInventoryLocations,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { ok, TestApp } from './support/test-app.js';

interface Breakdown {
  Applied: boolean;
  CouponCode: string | null;
  Name: string | null;
  DiscountType: string | null;
  SubTotal: number;
  EligibleSubTotal: number;
  DiscountAmount: number;
  ShippingDiscount: number;
  ShippingCharge: number | null;
  ShippingPending: boolean;
  TaxAmount: number;
  PayableAmount: number;
  Items: {
    VariantId: number;
    Quantity: number;
    LineSubTotal: number;
    DiscountAmount: number;
    Eligible: boolean;
  }[];
  CouponError: { Code: string; Message: string } | null;
}

const data = <T = Breakdown>(res: { body: unknown }): T =>
  (res.body as { Data: T }).Data;
const errorCode = (res: { body: unknown }): string | undefined =>
  (res.body as { ErrorCode?: string }).ErrorCode;

const BASE = '/storefront';

/** The storefront coupon routes, over HTTP on PostgreSQL. */
describe('Storefront coupons API', () => {
  let store: TestApp;
  let sequence = 0;
  /** tk 100.00 and tk 250.50. */
  let pen: number;
  let book: number;

  const product = async (price: string): Promise<number> => {
    const code = ++sequence;
    const productId = randomUUID();
    const variantId = randomUUID();
    await store.db
      .insert(catalogProducts)
      .values({ id: productId, code, name: `P${code}`, slug: `p-${code}` });
    await store.db.insert(catalogProductVariants).values({
      id: variantId,
      code,
      productId,
      sku: `SKU-${code}`,
      isDefault: true,
    });
    await store.db
      .insert(catalogVariantPrices)
      .values({ variantId, regularPrice: price });
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() })
      .where(eq(catalogProducts.id, productId));
    const [location] = await store.db.select().from(catalogInventoryLocations);
    await store.db
      .insert(catalogInventoryLevels)
      .values({ variantId, locationId: location.id, onHandQty: 100 });
    return code;
  };

  const coupon = async (change: Partial<typeof coupons.$inferInsert> = {}) => {
    const code = `CODE${++sequence}`;
    const [row] = await store.db
      .insert(coupons)
      .values({
        code,
        normalizedCode: code,
        name: `Coupon ${code}`,
        discountType: 'PERCENTAGE',
        discountValue: '10',
        status: 'ACTIVE',
        ...change,
      })
      .returning();
    return row;
  };

  const add = (token: string, variantId: number, quantity = 1) =>
    store
      .call('post', '/shoppingcart/items', { token })
      .send({ Data: { VariantId: variantId, Quantity: quantity } })
      .expect(ok);

  /** Customer `n` with two pens and a book: tk 450.50. */
  const shopper = async (n: number) => {
    const token = await store.customer(n);
    await add(token, pen, 2);
    await add(token, book);
    return token;
  };

  const apply = (token: string, CouponCode: string, extra: object = {}) =>
    store
      .call('post', `${BASE}/checkout/apply-coupon`, { token })
      .send({ Data: { CouponCode, ...extra } });
  const validate = (token: string, CouponCode: string) =>
    store
      .call('post', `${BASE}/checkout/validate-coupon`, { token })
      .send({ Data: { CouponCode } });
  const applied = (token: string, query = '') =>
    store.call('get', `${BASE}/checkout/coupon${query}`, { token });
  const remove = (token: string, query = '') =>
    store.call('delete', `${BASE}/checkout/coupon${query}`, { token });
  const available = (token: string) =>
    store.call('get', `${BASE}/coupons/available`, { token });
  const summary = (token: string, CouponCode?: string) =>
    store.call('post', '/checkout/summary', { token }).send({
      Data: {
        ShippingAddressId: 1,
        PaymentMethod: 'Payments.CashOnDelivery',
        CouponCode,
      },
    });
  const confirm = (token: string, CouponCode?: string) =>
    store.confirm(token, `storefront-coupon-${++sequence}`, { CouponCode });
  const savedCode = async (n: number) =>
    (
      await store.db
        .select()
        .from(cartStates)
        .where(eq(cartStates.ownerKey, `customer:${await customerId(n)}`))
    )[0]?.couponCode ?? null;
  const customerId = async (n: number): Promise<number> => {
    const [row] = await store.db
      .select({ id: customers.customerId })
      .from(customers)
      .where(eq(customers.email, `customer${n}@example.com`));
    return row.id;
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
    pen = await product('100.00');
    book = await product('250.50');
  });

  it('refuses guests on every route', async () => {
    const routes = [
      ['get', `${BASE}/coupons/available`],
      ['post', `${BASE}/checkout/apply-coupon`],
      ['post', `${BASE}/checkout/validate-coupon`],
      ['get', `${BASE}/checkout/coupon`],
      ['delete', `${BASE}/checkout/coupon`],
    ] as const;
    for (const [method, path] of routes) {
      await store
        .call(method, path, {})
        .send({ Data: { CouponCode: 'X' } })
        .expect(401);
    }
  });

  describe('GET /coupons/available', () => {
    it('lists only public coupons this customer can use', async () => {
      const token = await store.customer(1);
      const other = await store.customer(2);
      const shown = await coupon({
        isPublic: true,
        name: 'Eid sale',
        maximumDiscountAmount: '100',
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await coupon({ isPublic: false });
      await coupon({ isPublic: true, status: 'DRAFT' });
      await coupon({ isPublic: true, status: 'INACTIVE' });
      await coupon({ isPublic: true, expiresAt: new Date(Date.now() - 1000) });
      await coupon({ isPublic: true, startsAt: new Date(Date.now() + 1e7) });
      const mine = await coupon({ isPublic: true });
      await store.db
        .insert(couponCustomers)
        .values({ couponId: mine.id, customerId: await customerId(1) });
      const once = await coupon({ isPublic: true, perCustomerUsageLimit: 1 });
      const full = await coupon({ isPublic: true, totalUsageLimit: 1 });
      const res = await available(token).expect(ok);
      const items = data<{ Items: { CouponCode: string }[] }>(res).Items;
      expect(items.map((c) => c.CouponCode)).toEqual([
        shown.code,
        full.code,
        once.code,
        mine.code,
      ]);
      expect(items[0]).toEqual({
        CouponCode: shown.code,
        Name: 'Eid sale',
        Description: null,
        DiscountType: 'PERCENTAGE',
        DiscountValue: 10,
        MinimumOrderAmount: 0,
        MaximumDiscountAmount: 100,
        ExpiresAt: expect.any(String) as string,
        FirstOrderOnly: false,
        ApplicabilityScope: 'ALL_PRODUCTS',
      });
      // A coupon for someone else is not shown to anyone else.
      const others = data<{ Items: { CouponCode: string }[] }>(
        await available(other).expect(ok),
      ).Items;
      expect(others.map((c) => c.CouponCode)).not.toContain(mine.code);
    });

    it('hides used-up coupons and first-order coupons from those who ordered', async () => {
      const token = await shopper(1);
      const first = await coupon({ isPublic: true, firstOrderOnly: true });
      const once = await coupon({ isPublic: true, perCustomerUsageLimit: 1 });
      const limited = await coupon({ isPublic: true, totalUsageLimit: 1 });
      const codes = async () =>
        data<{ Items: { CouponCode: string }[] }>(
          await available(token).expect(ok),
        ).Items.map((c) => c.CouponCode);
      expect(await codes()).toEqual(
        expect.arrayContaining([first.code, once.code, limited.code]),
      );

      await confirm(token, once.code).expect(ok);
      const after = await codes();
      expect(after).not.toContain(once.code);
      expect(after).not.toContain(first.code);
      expect(after).toContain(limited.code);

      const stranger = await shopper(2);
      await confirm(stranger, limited.code).expect(ok);
      expect(
        data<{ Items: { CouponCode: string }[] }>(
          await available(token).expect(ok),
        ).Items.map((c) => c.CouponCode),
      ).not.toContain(limited.code);
    });
  });

  describe('apply, validate, read and remove', () => {
    it('prices the code from the cart and keeps it with the cart', async () => {
      const used = await coupon();
      const token = await shopper(1);

      const checked = data(await validate(token, used.code).expect(200));
      expect(checked).toMatchObject({
        Applied: true,
        CouponCode: used.code,
        DiscountType: 'PERCENTAGE',
        SubTotal: 450.5,
        EligibleSubTotal: 450.5,
        DiscountAmount: 45.05,
        ShippingDiscount: 0,
        ShippingCharge: 60,
        ShippingPending: false,
        TaxAmount: 0,
        PayableAmount: 465.45,
        CouponError: null,
      });
      expect(checked.Items).toEqual([
        {
          VariantId: pen,
          ProductId: pen,
          Quantity: 2,
          LineSubTotal: 200,
          DiscountAmount: 20,
          Eligible: true,
        },
        {
          VariantId: book,
          ProductId: book,
          Quantity: 1,
          LineSubTotal: 250.5,
          DiscountAmount: 25.05,
          Eligible: true,
        },
      ]);
      expect(await savedCode(1)).toBeNull();

      // Typed in any case, and the first answer's totals are checkout's.
      const done = data(
        await apply(token, used.code.toLowerCase()).expect(200),
      );
      expect(done.PayableAmount).toBe(465.45);
      expect(await savedCode(1)).toBe(used.code);
      expect(JSON.stringify(done)).not.toMatch(
        /cost|redemption|inventory|stock|updatedAt/i,
      );

      // Summary and confirm use it without being sent the code.
      expect(data<{ OrderTotal: number }>(await summary(token))).toMatchObject({
        OrderTotal: 465.45,
      });
      expect(data(await applied(token).expect(200))).toMatchObject({
        Applied: true,
        PayableAmount: 465.45,
      });

      const placed = await confirm(token).expect(ok);
      expect(data<{ OrderTotal: number }>(placed).OrderTotal).toBe(465.45);
      // The order spent it: the next cart starts without it.
      expect(await savedCode(1)).toBeNull();
      expect(
        (
          await store.db
            .select()
            .from(couponRedemptions)
            .where(eq(couponRedemptions.couponId, used.id))
        ).map((row) => row.status),
      ).toEqual(['RESERVED']);
    });

    it('removes the coupon, also when there is none', async () => {
      const used = await coupon();
      const token = await shopper(1);
      await apply(token, used.code).expect(200);

      expect(data(await remove(token).expect(200))).toMatchObject({
        Applied: false,
        CouponCode: null,
        DiscountAmount: 0,
        PayableAmount: 510.5,
      });
      expect(await savedCode(1)).toBeNull();
      expect(data(await summary(token))).toMatchObject({ OrderTotal: 510.5 });
      await remove(token).expect(200);
    });

    it('sends "" with a summary to leave the saved code out once', async () => {
      const used = await coupon();
      const token = await shopper(1);
      await apply(token, used.code).expect(200);

      expect(data(await summary(token, ''))).toMatchObject({
        OrderTotal: 510.5,
      });
      expect(data(await summary(token))).toMatchObject({ OrderTotal: 465.45 });
    });

    it('never trusts what the app sends', async () => {
      const used = await coupon({
        discountType: 'FIXED_AMOUNT',
        discountValue: '30',
      });
      const token = await shopper(1);

      for (const extra of [{ DiscountAmount: 400 }, { SubTotal: 1 }]) {
        await apply(token, used.code, extra).expect(400);
      }
      expect(await savedCode(1)).toBeNull();
      expect(data(await apply(token, used.code).expect(200))).toMatchObject({
        DiscountAmount: 30,
        SubTotal: 450.5,
      });
      await apply(token, '').expect(400);
      await apply(token, 'X'.repeat(51)).expect(400);
      await store
        .call('post', `${BASE}/checkout/apply-coupon`, { token })
        .send({})
        .expect(400);
    });

    it('answers a code that does not apply with its COUPON_ code', async () => {
      const token = await shopper(1);
      const draft = await coupon({ status: 'DRAFT' });
      const off = await coupon({ status: 'INACTIVE' });
      const minimum = await coupon({ minimumOrderAmount: '1000' });
      const gone = await coupon({ expiresAt: new Date(Date.now() - 1000) });
      const mine = await coupon();
      await store.customer(2);
      await store.db
        .insert(couponCustomers)
        .values({ couponId: mine.id, customerId: await customerId(2) });
      const cases: [string, number, string][] = [
        ['NOPE', 404, 'COUPON_NOT_FOUND'],
        [draft.code, 404, 'COUPON_NOT_FOUND'],
        [off.code, 422, 'COUPON_INACTIVE'],
        [minimum.code, 422, 'COUPON_MINIMUM_ORDER_NOT_MET'],
        [gone.code, 422, 'COUPON_EXPIRED'],
        [mine.code, 422, 'COUPON_CUSTOMER_NOT_ELIGIBLE'],
      ];
      for (const [code, status, expected] of cases) {
        for (const route of [apply, validate]) {
          const res = await route(token, code);
          expect([res.status, errorCode(res)]).toEqual([status, expected]);
        }
      }
      expect(await savedCode(1)).toBeNull();
    });

    it("refuses an empty cart and an address that is not the customer's", async () => {
      const used = await coupon();
      const empty = await store.customer(1);
      expect((await apply(empty, used.code)).status).toBe(400);

      const token = await shopper(2);
      expect(
        (await apply(token, used.code, { ShippingAddressId: 999 })).status,
      ).toBe(404);
      await remove(empty).expect(200);
    });

    it('checks the coupon again when the cart, the address or the coupon changes', async () => {
      const used = await coupon({ minimumOrderAmount: '400' });
      const token = await shopper(1);
      await apply(token, used.code).expect(200);

      // Fewer items: below the minimum. It stays applied but is named.
      const lines = (
        await store.call('get', '/shoppingcart', { token }).expect(ok)
      ).body as { Data: { Items: { Id: number }[] } };
      await store
        .call('delete', `/shoppingcart/items/${lines.Data.Items[1].Id}`, {
          token,
        })
        .expect(ok);
      const stale = data(await applied(token).expect(200));
      expect(stale).toMatchObject({
        Applied: false,
        CouponCode: used.code,
        PayableAmount: 260,
        CouponError: { Code: 'COUPON_MINIMUM_ORDER_NOT_MET' },
      });
      // Checkout will not quietly drop it.
      const refused = await summary(token);
      expect([refused.status, errorCode(refused)]).toEqual([
        422,
        'COUPON_MINIMUM_ORDER_NOT_MET',
      ]);

      await add(token, book);
      expect(data(await applied(token).expect(200))).toMatchObject({
        Applied: true,
        CouponError: null,
      });

      // The admin switches the coupon off.
      await store.db
        .update(coupons)
        .set({ status: 'INACTIVE', updatedAt: new Date() })
        .where(eq(coupons.id, used.id));
      expect(data(await applied(token).expect(200))).toMatchObject({
        Applied: false,
        CouponError: { Code: 'COUPON_INACTIVE' },
      });
      expect((await confirm(token)).status).toBe(422);

      await remove(token).expect(200);
      await confirm(token).expect(ok);
    });

    it("does not discount other customers' carts or leak their codes", async () => {
      const used = await coupon();
      const first = await shopper(1);
      const second = await shopper(2);
      await apply(first, used.code).expect(200);

      expect(data(await applied(second).expect(200))).toMatchObject({
        Applied: false,
        CouponCode: null,
      });
      expect(await savedCode(2)).toBeNull();
    });

    it('prices delivery from the default address, or leaves it pending', async () => {
      const free = await coupon({
        discountType: 'FREE_SHIPPING',
        discountValue: '0',
      });
      const token = await shopper(1);
      expect(data(await apply(token, free.code).expect(200))).toMatchObject({
        ShippingDiscount: 60,
        ShippingCharge: 0,
        DiscountAmount: 0,
        PayableAmount: 450.5,
      });

      // No address at all: the charge is not known yet.
      await store.db
        .update(customers)
        .set({ addresses: [], defaultAddressId: null })
        .where(eq(customers.customerId, await customerId(1)));
      expect(data(await validate(token, free.code).expect(200))).toMatchObject({
        ShippingPending: true,
        ShippingCharge: null,
        PayableAmount: 450.5,
      });
      expect(data(await validate(token, free.code).expect(200))).toMatchObject({
        Applied: true,
      });
      await applied(token, '?ShippingAddressId=1').expect(404);
    });
  });
});
