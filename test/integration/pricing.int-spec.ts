import { randomUUID } from 'node:crypto';
import {
  catalogCategories,
  catalogProductCategories,
  catalogProducts,
  catalogProductVariants,
} from '../../src/database/schema/product-catalog.js';
import { PricingService } from '../../src/modules/variant-pricing/pricing.service.js';
import { TestApp } from './support/test-app.js';

interface Price {
  regularPrice: string;
  salePrice: string | null;
  costPrice: string | null;
  currency: string;
  saleStartAt: string | null;
  effectivePrice: string;
  onSale: boolean;
}

interface VariantPrice {
  variantId: number;
  sku: string;
  price: Price | null;
}

const BASE = '/admin/catalog/products/1';
const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const code = (res: { body: unknown }) => (res.body as { code: string }).code;

describe('Variant prices', () => {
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
    await store.db.insert(catalogProducts).values({
      id: randomUUID(),
      code: 1,
      name: 'Pen',
      slug: 'pen',
    });
  });

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) => {
    const request = store.call(method, `${BASE}${path}`, { token: admin });
    return body ? request.send(body) : request;
  };

  /** One variant of a SIMPLE product, or one per ink colour; their ids. */
  async function variants(count = 2): Promise<number[]> {
    const create = async (sku: string, optionIds?: number[]) =>
      data<{ variantId: number }>(
        await call('post', '/variants', { sku, optionIds }).expect(201),
      ).variantId;
    if (count === 1) return [await create('PEN-1')];

    const [{ id }] = await store.db
      .update(catalogProducts)
      .set({ productType: 'VARIABLE' })
      .returning({ id: catalogProducts.id });
    const { categoryId, attributeId, optionIds } = await axis(count);
    await store.db
      .insert(catalogProductCategories)
      .values({ productId: id, categoryId, isPrimary: true });
    await call('put', '/variant-axes', { axes: [{ attributeId }] }).expect(200);
    const created: number[] = [];
    for (const [index, optionId] of optionIds.entries()) {
      created.push(await create(`PEN-${index + 1}`, [optionId]));
    }
    return created;
  }

  async function axis(count: number) {
    const categoryId = randomUUID();
    await store.db
      .insert(catalogCategories)
      .values({ id: categoryId, code: 1, name: 'Pens', slug: 'pens' });
    const send = (method: 'post' | 'put', path: string, body: object) =>
      store.call(method, `/admin/catalog${path}`, { token: admin }).send(body);
    const res = await send('post', '/attributes', {
      key: 'ink',
      name: 'Ink',
      inputType: 'SELECT',
      scope: 'VARIANT_OPTION',
      options: Array.from({ length: count }, (_, i) => ({ value: `C${i}` })),
    }).expect(201);
    const attribute = data<{
      attributeId: number;
      options: { optionId: number }[];
    }>(res);
    await send(
      'put',
      `/categories/1/attributes/${attribute.attributeId}`,
      {},
    ).expect(200);
    return {
      categoryId,
      attributeId: attribute.attributeId,
      optionIds: attribute.options.map((o) => o.optionId),
    };
  }

  const set = (variantId: number, body: object) =>
    call('put', `/variants/${variantId}/price`, body);

  const list = async () =>
    data<VariantPrice[]>(await call('get', '/prices').expect(200));

  it('is for administrators only', async () => {
    await store.call('get', `${BASE}/prices`).expect(401);
    const customer = await store.customer(1);
    await store.call('get', `${BASE}/prices`, { token: customer }).expect(403);
  });

  it('prices each variant on its own', async () => {
    const [first, second] = await variants();
    expect((await list()).map((v) => v.price)).toEqual([null, null]);

    const saved = data<VariantPrice>(
      await set(first, {
        regularPrice: '1250',
        salePrice: '999.5',
        costPrice: '700.05',
      }).expect(200),
    );
    expect(saved.price).toMatchObject({
      regularPrice: '1250.00',
      salePrice: '999.50',
      costPrice: '700.05',
      currency: 'BDT',
      effectivePrice: '999.50',
      onSale: true,
    });
    await set(second, { regularPrice: '10.00' }).expect(200);
    expect((await list()).map((v) => v.price?.effectivePrice)).toEqual([
      '999.50',
      '10.00',
    ]);

    // A replacement clears what it leaves out.
    const replaced = data<VariantPrice>(
      await set(first, { regularPrice: '1300.00' }).expect(200),
    );
    expect(replaced.price).toMatchObject({
      salePrice: null,
      costPrice: null,
      onSale: false,
      effectivePrice: '1300.00',
    });
  });

  it('applies a sale only inside its dates', async () => {
    const [only] = await variants(1);
    const sale = async (saleStartAt: string, saleEndAt: string) =>
      data<VariantPrice>(
        await set(only, {
          regularPrice: '100.00',
          salePrice: '80.00',
          saleStartAt,
          saleEndAt,
        }).expect(200),
      ).price!;

    const running = await sale(
      '2020-01-01T00:00:00+06:00',
      '2099-01-01T00:00:00Z',
    );
    expect(running.saleStartAt).toBe('2019-12-31T18:00:00.000Z');
    expect(running.effectivePrice).toBe('80.00');
    const later = await sale('2098-01-01T00:00:00Z', '2099-01-01T00:00:00Z');
    expect(later.effectivePrice).toBe('100.00');
    const over = await sale('2020-01-01T00:00:00Z', '2021-01-01T00:00:00Z');
    expect(over.onSale).toBe(false);
  });

  it('refuses invalid prices', async () => {
    const [only] = await variants(1);
    const date = '2026-12-20T00:00:00Z';
    const bad: object[] = [
      {},
      { regularPrice: 100 },
      { regularPrice: '-1' },
      { regularPrice: '1.005' },
      { regularPrice: '100', salePrice: '100.01' },
      { regularPrice: '100', costPrice: '-5' },
      { regularPrice: '100', currency: 'USD' },
      { regularPrice: '100', saleStartAt: date },
      { regularPrice: '100', salePrice: '9', saleStartAt: '2026-12-20' },
      {
        regularPrice: '100',
        salePrice: '9',
        saleStartAt: date,
        saleEndAt: date,
      },
    ];
    for (const body of bad) await set(only, body).expect(400);
    expect((await list())[0].price).toBeNull();
    // A sale price equal to the regular price is allowed, as is zero.
    await set(only, { regularPrice: '0', salePrice: '0' }).expect(200);
    await set(999999, { regularPrice: '1' }).expect(404);
  });

  it('saves a list of prices all or none', async () => {
    const [first, second] = await variants();
    const bulk = (prices: object[]) => call('put', '/prices', { prices });

    const res = await bulk([
      { variantId: first, regularPrice: '10' },
      { variantId: second, regularPrice: '10', salePrice: '11' },
    ]).expect(400);
    expect(res.body).toMatchObject({
      errors: [
        `Variant ${second}: salePrice must not be more than regularPrice`,
      ],
    });
    await bulk([
      { variantId: first, regularPrice: '10' },
      { variantId: 999999, regularPrice: '10' },
    ]).expect(404);
    await bulk([
      { variantId: first, regularPrice: '10' },
      { variantId: first, regularPrice: '12' },
    ]).expect(400);
    expect((await list()).map((v) => v.price)).toEqual([null, null]);

    await bulk([
      { variantId: first, regularPrice: '10' },
      { variantId: second, regularPrice: '12' },
    ]).expect(200);
    expect((await list()).map((v) => v.price?.regularPrice)).toEqual([
      '10.00',
      '12.00',
    ]);
  });

  it('keeps an active product priced', async () => {
    const [only] = await variants(1);
    expect(code(await call('delete', `/variants/${only}/price`))).toBe(
      'PRICE_NOT_FOUND',
    );
    await set(only, { regularPrice: '10' }).expect(200);
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() });

    const res = await call('delete', `/variants/${only}/price`).expect(409);
    expect(code(res)).toBe('VARIANT_NOT_SELLABLE');

    await store.db.update(catalogProducts).set({ status: 'DRAFT' });
    await call('delete', `/variants/${only}/price`).expect(200);
    expect((await list())[0].price).toBeNull();
  });

  it('never gives the cost to the public', async () => {
    const [only] = await variants(1);
    await set(only, {
      regularPrice: '100',
      salePrice: '90',
      costPrice: '55.55',
    }).expect(200);
    const [row] = await store.db
      .select({ id: catalogProductVariants.id })
      .from(catalogProductVariants);

    const prices = await store.app.get(PricingService).publicPrices([row.id]);
    expect(prices.get(row.id)).toEqual({
      regularPrice: '100.00',
      effectivePrice: '90.00',
      onSale: true,
      currency: 'BDT',
      saleEndsAt: null,
    });
    const variantRes = await call('get', '/variants').expect(200);
    expect(JSON.stringify(variantRes.body)).not.toMatch(/55\.55|costPrice/);
  });
});
