import { sql } from 'drizzle-orm';
import {
  catalogProducts,
  catalogVariantPrices,
} from '../../src/database/schema/product-catalog.js';
import { ReservationsService } from '../../src/modules/inventory/reservations.service.js';
import {
  effectivePrice,
  effectivePriceSql,
} from '../../src/modules/variant-pricing/effective-price.js';
import { TestApp } from './support/test-app.js';

const ADMIN = '/admin/catalog';

interface Card {
  ProductId: number;
  Name: string;
  Slug: string;
  Price: string;
  RegularPrice: string;
  MaxPrice: string;
  OnSale: boolean;
  Availability: string;
  Brand: { Name: string } | null;
  ImageUrl: string | null;
  DefaultVariantId: number | null;
}

interface Page {
  Items: Card[];
  TotalCount: number;
  TotalPages: number;
}

const data = <T>(res: { body: unknown }): T => (res.body as { Data: T }).Data;

describe('Storefront API', () => {
  let store: TestApp;
  let admin: string;
  let seen: string[];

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
    seen = [];
  });

  /** A guest's request; what it answers is kept for the leak check. */
  const get = async (path: string, status = 200) => {
    const res = await store.call('get', `/storefront${path}`);
    expect([path, res.status, res.body]).toEqual([path, status, res.body]);
    seen.push(JSON.stringify(res.body));
    return res;
  };

  const names = async (query: string) =>
    data<Page>(await get(`/products?${query}`)).Items.map((i) => i.Name);

  const manage = async <T = unknown>(
    method: 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ): Promise<T> => {
    const request = store.call(method, `${ADMIN}${path}`, { token: admin });
    const res = await (body ? request.send(body) : request);
    if (res.status >= 300) {
      throw new Error(`${path}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return (res.body as { data: T }).data;
  };

  const variantsOf = async (productId: number) => {
    const res = await store
      .call('get', `${ADMIN}/products/${productId}/variants`, { token: admin })
      .expect(200);
    return (res.body as { data: { variantId: number; sku: string }[] }).data;
  };

  const category = async (name: string, parentId?: number) =>
    (
      await manage<{ categoryId: number }>('post', '/categories', {
        name,
        parentId,
      })
    ).categoryId;

  const brand = async (name: string) =>
    (await manage<{ brandId: number }>('post', '/brands', { name })).brandId;

  const setPrice = (
    productId: number,
    variantId: number,
    price: object,
  ): Promise<unknown> =>
    manage('put', `/products/${productId}/variants/${variantId}/price`, {
      costPrice: '7.77',
      ...price,
    });

  const receive = (variantId: number, quantity: number) =>
    manage('post', '/inventory/adjustments', {
      items: [{ variantId, type: 'RECEIPT', quantity }],
    });

  /** A published SIMPLE product with this much stock. */
  const publish = async (
    name: string,
    price: string,
    { stock = 0, ...extra }: Record<string, unknown> & { stock?: number } = {},
  ) => {
    const sku = name.toUpperCase().replace(/\W+/g, '-');
    const { productId } = await manage<{ productId: number }>(
      'post',
      '/products',
      {
        name,
        categoryIds: [await category(`${name} things`)],
        ...extra,
        variant: { sku },
      },
    );
    const [{ variantId }] = await variantsOf(productId);
    await setPrice(productId, variantId, { regularPrice: price });
    if (stock > 0) await receive(variantId, stock);
    await manage('patch', `/products/${productId}/status`, {
      status: 'ACTIVE',
    });
    return { productId, variantId, sku };
  };

  const attribute = async (
    key: string,
    scope: string,
    values: string[],
    categoryId: number,
  ) => {
    const created = await manage<{
      attributeId: number;
      options: { optionId: number }[];
    }>('post', '/attributes', {
      key,
      name: key,
      inputType: 'SELECT',
      scope,
      options: values.map((value) => ({ value })),
    });
    await manage(
      'put',
      `/categories/${categoryId}/attributes/${created.attributeId}`,
      { isFilterable: true },
    );
    return {
      id: created.attributeId,
      options: created.options.map((o) => o.optionId),
    };
  };

  /** A tee in Clothes > Shirts: red 300 (in stock), blue 500 (sold out). */
  const tee = async () => {
    const clothes = await category('Clothes');
    const shirts = await category('Shirts', clothes);
    const colour = await attribute(
      'colour',
      'VARIANT_OPTION',
      ['Red', 'Blue'],
      clothes,
    );
    const fabric = await attribute(
      'fabric',
      'PRODUCT_SPECIFICATION',
      ['Cotton', 'Linen'],
      clothes,
    );
    const brandId = await brand('Acme');
    const { productId } = await manage<{ productId: number }>(
      'post',
      '/products',
      {
        name: 'Soft Tee',
        productType: 'VARIABLE',
        brandId,
        categoryIds: [shirts],
        shortDescription: 'Everyday cotton shirt',
        tags: ['summer'],
        showOnHomepage: true,
      },
    );
    await manage('put', `/products/${productId}/specifications`, {
      specifications: [
        { attributeId: fabric.id, optionIds: [fabric.options[0]] },
      ],
    });
    await manage('post', `/products/${productId}/variants/generate`, {
      axes: [colour.id],
      variants: colour.options.map((option, i) => ({
        optionIds: [option],
        sku: ['TEE-RED', 'TEE-BLUE'][i],
      })),
    });
    const [red, blue] = (await variantsOf(productId)).map((v) => v.variantId);
    await setPrice(productId, red, { regularPrice: '300' });
    await setPrice(productId, blue, { regularPrice: '500' });
    await receive(red, 5);
    await manage('patch', `/products/${productId}/status`, {
      status: 'ACTIVE',
    });
    await manage('post', `/products/${productId}/images`, {
      url: 'https://example.test/tee.jpg',
    });
    await manage('post', `/products/${productId}/variants/${blue}/images`, {
      url: 'https://example.test/blue.jpg',
    });
    return { productId, red, blue, clothes, shirts, brandId, colour, fabric };
  };

  it('shows only published products and sellable variants', async () => {
    const { productId, blue } = await tee();
    const pen = await publish('Pen', '10');
    await manage('post', '/products', {
      name: 'Draft',
      variant: { sku: 'DRAFT-1' },
    });
    expect(await names('SortBy=newest')).toEqual(['Pen', 'Soft Tee']);
    await get('/products/draft', 404);

    await manage('patch', `/products/${pen.productId}/status`, {
      status: 'ARCHIVED',
    });
    expect(await names('')).toEqual(['Soft Tee']);
    const gone = await get('/products/pen', 404);
    expect(gone.body).toEqual({
      Data: null,
      Message: 'Product not found',
      ErrorList: ['Product not found'],
      ErrorCode: 'PRODUCT_NOT_FOUND',
    });

    await manage('put', `/products/${productId}/variants/${blue}`, {
      sku: 'TEE-BLUE',
      status: 'INACTIVE',
    });
    const details = data<{
      Variants: { Sku: string }[];
      Options: { Values: { Value: string }[] }[];
      MaxPrice: string;
    }>(await get('/products/soft-tee'));
    expect(details.Variants.map((v) => v.Sku)).toEqual(['TEE-RED']);
    expect(details.Options[0].Values.map((v) => v.Value)).toEqual(['Red']);
    expect(details.MaxPrice).toBe('300.00');
    await get(`/products/soft-tee?VariantId=${blue}`, 404);
  });

  it('gives a product page everything it needs, and nothing private', async () => {
    const { red, blue, productId } = await tee();
    const page = data<Record<string, unknown>>(await get('/products/soft-tee'));
    expect(page).toMatchObject({
      Name: 'Soft Tee',
      Brand: { Name: 'Acme', Slug: 'acme' },
      Breadcrumb: [{ Name: 'Clothes' }, { Name: 'Shirts' }],
      Images: [{ Url: 'https://example.test/tee.jpg' }],
      Specifications: [{ Key: 'fabric', Values: ['Cotton'] }],
      Options: [
        { Key: 'colour', Values: [{ Value: 'Red' }, { Value: 'Blue' }] },
      ],
      Variants: [
        {
          VariantId: red,
          Sku: 'TEE-RED',
          Price: '300.00',
          Availability: 'IN_STOCK',
          Attributes: [{ Name: 'colour', Value: 'Red' }],
          Images: [],
        },
        {
          VariantId: blue,
          Price: '500.00',
          Availability: 'OUT_OF_STOCK',
          Images: [{ Url: 'https://example.test/blue.jpg' }],
        },
      ],
      SelectedVariantId: red,
      Price: '300.00',
      MaxPrice: '500.00',
    });
    expect(
      data<{ Price: string }>(await get(`/products/soft-tee?VariantId=${blue}`))
        .Price,
    ).toBe('500.00');

    // A renamed product still answers on its old address.
    await store.db
      .update(catalogProducts)
      .set({ slug: 'new-tee' })
      .where(sql`${catalogProducts.code} = ${productId}`);
    await store.db.execute(sql`
      insert into catalog.product_slug_history (slug, product_id)
      select 'old-tee', id from catalog.products where code = ${productId}
    `);
    expect(data<{ Slug: string }>(await get('/products/old-tee')).Slug).toBe(
      'new-tee',
    );

    // Stock quantities, costs and internal ids never leave.
    const reservations = store.app.get(ReservationsService);
    await reservations.reserve({
      reference: 'held',
      items: [{ variantId: red, quantity: 1 }],
    });
    for (const path of [
      '/products',
      '/products/new-tee',
      '/products/new-tee/related',
      '/collections/featured',
      '/collections/new-arrivals',
      '/collections/best-selling',
      '/categories',
      '/categories/shirts',
      '/categories/shirts/products',
      '/brands',
      '/filters',
    ]) {
      await get(path);
    }
    const checked = await store
      .call('post', '/storefront/variants/check')
      .send({ Data: { Items: [{ VariantId: red, Quantity: 99 }] } })
      .expect(200);
    expect([...seen, JSON.stringify(checked.body)].join()).not.toMatch(
      /cost|7\.77|onHand|availableQty|reserv|safety|threshold|backorderLimit|movement|[0-9a-f]{8}-[0-9a-f]{4}-/i,
    );
  });

  it('filters, sorts and pages', async () => {
    const t = await tee();
    await publish('Pen', '10', { stock: 3 });
    await publish('Notebook', '80');

    expect(await names('SortBy=priceAsc')).toEqual([
      'Pen',
      'Notebook',
      'Soft Tee',
    ]);
    expect(await names('SortBy=priceDesc')).toEqual([
      'Soft Tee',
      'Notebook',
      'Pen',
    ]);
    expect(await names('PriceMin=11&PriceMax=299')).toEqual(['Notebook']);
    expect(await names('InStock=true&SortBy=priceAsc')).toEqual([
      'Pen',
      'Soft Tee',
    ]);
    expect(await names(`BrandIds=${t.brandId},999`)).toEqual(['Soft Tee']);
    expect(await names(`CategoryId=${t.clothes}`)).toEqual(['Soft Tee']);

    const [red, blue] = t.colour.options;
    const [cotton, linen] = t.fabric.options;
    expect(await names(`Attributes=colour:${blue}`)).toEqual(['Soft Tee']);
    expect(await names(`Attributes=fabric:${cotton}`)).toEqual(['Soft Tee']);
    expect(await names(`Attributes=fabric:${linen}`)).toEqual([]);
    expect(
      await names(
        `Attributes=fabric:${linen},${cotton}&Attributes=colour:${red}`,
      ),
    ).toEqual(['Soft Tee']);
    // One variant must meet all: blue is sold out and costs 500.
    expect(await names(`Attributes=colour:${blue}&InStock=true`)).toEqual([]);
    expect(await names(`Attributes=colour:${blue}&PriceMax=400`)).toEqual([]);

    const second = data<Page>(
      await get('/products?SortBy=priceAsc&PageSize=2&PageNumber=2'),
    );
    expect(second).toMatchObject({
      TotalCount: 3,
      TotalPages: 2,
      PageNumber: 2,
      PageSize: 2,
      Items: [{ Name: 'Soft Tee', ImageUrl: 'https://example.test/tee.jpg' }],
    });
    expect(data<Page>(await get('/products?PageNumber=9')).TotalCount).toBe(3);

    for (const bad of [
      'PageSize=101',
      'SortBy=cheap',
      'PriceMin=abc',
      'Attributes=colour:red',
      'Attributes=nothing:1',
      'costPrice=1',
    ]) {
      await get(`/products?${bad}`, 400);
    }
    await get('/products?CategoryId=999', 404);
  });

  it('searches by word starts and SKU', async () => {
    await tee();
    await publish('Gel Pen', '10');
    expect(await names('Search=sof')).toEqual(['Soft Tee']);
    expect(await names('Search=summ')).toEqual(['Soft Tee']);
    expect(await names('Search=soft%20everyday')).toEqual(['Soft Tee']);
    expect(await names('Search=tee-bl')).toEqual(['Soft Tee']);
    expect(await names('Search=gel')).toEqual(['Gel Pen']);
    expect(await names('Search=%25%27%3A*')).toEqual([]);
  });

  it('prices sales on the server', async () => {
    const pen = await publish('Pen', '100', { stock: 1 });
    const sale = (from: string, to: string) =>
      setPrice(pen.productId, pen.variantId, {
        regularPrice: '100',
        salePrice: '60',
        saleStartAt: from,
        saleEndAt: to,
      });
    const card = async () => data<Page>(await get('/products')).Items[0];

    await sale('2020-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z');
    expect(await card()).toMatchObject({
      Price: '60.00',
      RegularPrice: '100.00',
      OnSale: true,
    });
    expect(await names('PriceMax=60')).toEqual(['Pen']);

    await sale('2998-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z');
    expect(await card()).toMatchObject({ Price: '100.00', OnSale: false });
    expect(await names('PriceMax=60')).toEqual([]);

    // The SQL and TypeScript rules agree at the edges of the window.
    const [row] = await store.db.select().from(catalogVariantPrices);
    const { saleStartAt, saleEndAt } = row;
    for (const at of [saleStartAt!, saleEndAt!, new Date()]) {
      const [{ price }] = await store.db
        .select({ price: effectivePriceSql({ at }) })
        .from(catalogVariantPrices);
      expect(price).toBe(effectivePrice(row, { at }).effectivePrice);
    }
  });

  it('serves the category tree and its products', async () => {
    const t = await tee();
    const tree = data<{ Name: string; Children: { Name: string }[] }[]>(
      await get('/categories'),
    );
    expect(tree.find((c) => c.Name === 'Clothes')?.Children).toMatchObject([
      { Name: 'Shirts' },
    ]);
    expect(data(await get('/categories/shirts'))).toMatchObject({
      Name: 'Shirts',
      Breadcrumb: [{ Name: 'Clothes' }, { Name: 'Shirts' }],
    });
    expect(
      data<Page>(await get('/categories/clothes/products')).TotalCount,
    ).toBe(1);

    // An inactive category hides its subtree, not the products.
    await manage('patch', `/categories/${t.clothes}/status`, {
      status: 'INACTIVE',
    });
    await get('/categories/shirts', 404);
    await get('/categories/clothes/products', 404);
    expect(
      data<{ Breadcrumb: unknown[] }>(await get('/products/soft-tee'))
        .Breadcrumb,
    ).toEqual([]);

    expect(data(await get('/brands'))).toMatchObject([{ Name: 'Acme' }]);
    await manage('patch', `/brands/${t.brandId}/status`, {
      status: 'INACTIVE',
    });
    expect(data(await get('/brands'))).toEqual([]);
    expect(data<Page>(await get('/products')).Items[0].Brand).toBeNull();
  });

  it('offers filter choices', async () => {
    const t = await tee();
    await publish('Pen', '10');
    expect(data(await get(`/filters?CategoryId=${t.shirts}`))).toEqual({
      PriceRange: { Min: '300.00', Max: '500.00' },
      Brands: [{ BrandId: t.brandId, Name: 'Acme', Count: 1 }],
      Attributes: [
        expect.objectContaining({
          Key: 'colour',
          Values: [
            expect.objectContaining({ Label: 'Red', Count: 1 }),
            expect.objectContaining({ Label: 'Blue', Count: 1 }),
          ],
        }),
        expect.objectContaining({
          Key: 'fabric',
          Values: [
            {
              Value: String(t.fabric.options[0]),
              Label: 'Cotton',
              SwatchHex: null,
              Count: 1,
            },
          ],
        }),
      ],
    });
    expect(
      data<{ PriceRange: { Min: string } }>(await get('/filters')).PriceRange
        .Min,
    ).toBe('10.00');
    expect(data(await get('/filters?Search=zzz'))).toEqual({
      PriceRange: null,
      Brands: [],
      Attributes: [],
    });
  });

  it('lists collections, related and best-selling products', async () => {
    const t = await tee();
    const pen = await publish('Pen', '10', { stock: 5, brandId: t.brandId });
    await publish('Lamp', '90');
    const cards = async (path: string) =>
      data<Page>(await get(path)).Items.map((i) => i.Name);

    expect(await cards('/collections/featured')).toEqual(['Soft Tee']);
    expect(await cards('/collections/new-arrivals')).toEqual([
      'Lamp',
      'Pen',
      'Soft Tee',
    ]);
    expect(
      data<Card[]>(await get('/products/soft-tee/related')).map((c) => c.Name),
    ).toEqual(['Pen']);

    expect(await cards('/collections/best-selling')).toEqual([]);
    const reservations = store.app.get(ReservationsService);
    await reservations.reserve({
      reference: 'sale-1',
      items: [{ variantId: pen.variantId, quantity: 2 }],
    });
    await reservations.consume('sale-1');
    expect(await cards('/collections/best-selling')).toEqual(['Pen']);
    expect((await names('SortBy=popularity'))[0]).toBe('Pen');
  });

  it('checks variants before they are bought', async () => {
    const t = await tee();
    const check = async (Items: object[], status = 200) => {
      const res = await store
        .call('post', '/storefront/variants/check')
        .send({ Data: { Items } })
        .expect(status);
      return res;
    };
    const answer = data(
      await check([
        { VariantId: t.red, Quantity: 2 },
        { VariantId: t.blue, Quantity: 1 },
        { VariantId: 999999, Quantity: 1 },
      ]),
    );
    expect(answer).toMatchObject({
      CanPurchaseAll: false,
      Items: [
        { CanPurchase: true, Price: '300.00', LineTotal: '600.00' },
        { CanPurchase: false, Problem: 'OUT_OF_STOCK' },
        { CanPurchase: false, Problem: 'VARIANT_UNAVAILABLE', Price: null },
      ],
    });
    expect(
      data(await check([{ VariantId: t.red, Quantity: 6 }])),
    ).toMatchObject({ Items: [{ Problem: 'QUANTITY_NOT_AVAILABLE' }] });

    await manage('put', `/inventory/${t.blue}/settings`, {
      allowBackorder: true,
      backorderLimit: 2,
    });
    expect(
      data(await check([{ VariantId: t.blue, Quantity: 2 }])),
    ).toMatchObject({
      CanPurchaseAll: true,
      Items: [{ Availability: 'BACKORDER' }],
    });

    await check([], 400);
    await check([{ VariantId: t.red, Quantity: 0 }], 400);
    await check(
      [
        { VariantId: t.red, Quantity: 1 },
        { VariantId: t.red, Quantity: 1 },
      ],
      400,
    );
  });

  it('needs the device id, and accepts only a valid token', async () => {
    await store
      .call('get', '/storefront/products', { deviceId: '' })
      .expect(400);
    await store
      .call('get', '/storefront/products', { token: 'nonsense' })
      .expect(401);
    await store
      .call('get', '/storefront/products', { token: await store.customer(1) })
      .expect(200);
  });

  it('costs the same queries for one product as for many', async () => {
    const pool = (
      store.db as unknown as {
        $client: { query: (...args: unknown[]) => unknown };
      }
    ).$client;
    const queries = async () => {
      const spy = vi.spyOn(pool, 'query');
      await get('/products');
      const calls = spy.mock.calls.length;
      spy.mockRestore();
      return calls;
    };
    await publish('One', '1');
    const one = await queries();
    for (const name of ['Two', 'Three', 'Four']) await publish(name, '1');
    expect(one).toBeGreaterThan(0);
    expect(await queries()).toBe(one);
  });
});
