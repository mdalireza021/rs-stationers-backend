import { RequestMethod } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { InventoryModule } from '../../src/modules/inventory/inventory.module.js';
import { ReservationsService } from '../../src/modules/inventory/reservations.service.js';
import { AttributesModule } from '../../src/modules/attributes/attributes.module.js';
import { ProductManagementModule } from '../../src/modules/product-management/product-management.module.js';
import { VariantPricingModule } from '../../src/modules/variant-pricing/variant-pricing.module.js';
import { VariantsModule } from '../../src/modules/variants/variants.module.js';
import { TestApp } from './support/test-app.js';

const BASE = '/admin/catalog';

const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const error = (res: { body: unknown }) =>
  res.body as { code: string; errors: string[] };

interface Page<T> {
  items: T[];
  totalCount: number;
}

interface Product {
  productId: number;
  name: string;
  slug: string;
  status: string;
  brand: { name: string } | null;
  categories: { categoryId: number; isPrimary: boolean }[];
  description: string | null;
  publishedAt: string | null;
}

interface ListItem {
  name: string;
  variantCount: number;
  minPrice: string | null;
  maxPrice: string | null;
  availableQty: number;
  imageUrl: string | null;
  primaryCategory: { name: string } | null;
}

describe('Product management', () => {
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

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) => {
    const request = store.call(method, `${BASE}${path}`, { token: admin });
    return body ? request.send(body) : request;
  };

  const create = async <T>(path: string, body: object): Promise<T> =>
    data<T>(await call('post', path, body).expect(201));

  const brand = (name: string) =>
    create<{ brandId: number; slug: string }>('/brands', { name });

  const category = (name: string, parentId?: number) =>
    create<{ categoryId: number; slug: string }>('/categories', {
      name,
      parentId,
    });

  const simple = (name: string, sku: string, extra: object = {}) =>
    create<Product>('/products', { name, variant: { sku }, ...extra });

  const setStatus = (productId: number, status: string) =>
    call('patch', `/products/${productId}/status`, { status });

  const names = async (query: string) =>
    data<Page<ListItem>>(
      await call('get', `/products?${query}`).expect(200),
    ).items.map((item) => item.name);

  const price = (productId: number, variantId: number, regularPrice: string) =>
    call('put', `/products/${productId}/variants/${variantId}/price`, {
      regularPrice,
      costPrice: '1.23',
    }).expect(200);

  const variantIds = async (productId: number) =>
    data<{ variantId: number }[]>(
      await call('get', `/products/${productId}/variants`).expect(200),
    ).map((v) => v.variantId);

  const receive = (variantId: number, quantity: number) =>
    call('post', '/inventory/adjustments', {
      items: [{ variantId, type: 'RECEIPT', quantity }],
    }).expect(200);

  it('guards every route of the new catalog', async () => {
    const routes = [
      AttributesModule,
      VariantsModule,
      VariantPricingModule,
      InventoryModule,
      ProductManagementModule,
    ]
      .flatMap(
        (module) =>
          Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) as (new (
            ...args: never[]
          ) => object)[],
      )
      .flatMap((controller) => {
        const root = Reflect.getMetadata('path', controller) as string;
        return Object.getOwnPropertyNames(controller.prototype).flatMap(
          (name) => {
            const handler = (controller.prototype as Record<string, object>)[
              name
            ];
            const path = Reflect.getMetadata('path', handler) as
              string | undefined;
            if (name === 'constructor' || path === undefined) return [];
            if (!root.startsWith('admin/')) return [];
            const method = Reflect.getMetadata(
              'method',
              handler,
            ) as RequestMethod;
            const url = `/${root}/${path === '/' ? '' : path}`
              .replace(/\/$/, '')
              .replace(/:\w+/g, '1');
            return [
              {
                method: RequestMethod[method].toLowerCase() as 'get',
                url,
              },
            ];
          },
        );
      });
    expect(routes.length).toBeGreaterThan(60);

    const customer = await store.customer(1);
    for (const { method, url } of routes) {
      const anonymous = await store.call(method, url);
      const forbidden = await store.call(method, url, { token: customer });
      expect([method, url, anonymous.status, forbidden.status]).toEqual([
        method,
        url,
        401,
        403,
      ]);
    }
  });

  it('takes a product from creation to a stock report', async () => {
    const acme = await brand('Acme');
    const clothes = await category('Clothes');
    const shirts = await category('Shirts', clothes.categoryId);

    const attribute = async (key: string, scope: string, values: string[]) => {
      const created = await create<{
        attributeId: number;
        options: { optionId: number }[];
      }>('/attributes', {
        key,
        name: key,
        inputType: 'SELECT',
        scope,
        options: values.map((value) => ({ value })),
      });
      await call(
        'put',
        `/categories/${clothes.categoryId}/attributes/${created.attributeId}`,
        { isRequired: true },
      ).expect(200);
      return created;
    };
    const fabric = await attribute('fabric', 'PRODUCT_SPECIFICATION', [
      'Cotton',
    ]);
    const colour = await attribute('colour', 'VARIANT_OPTION', ['Red', 'Blue']);

    const shirt = await create<Product>('/products', {
      name: 'Tee',
      productType: 'VARIABLE',
      brandId: acme.brandId,
      categoryIds: [shirts.categoryId],
      description: '<p onclick="x()">Soft<script>alert(1)</script></p>',
    });
    expect(shirt).toMatchObject({
      slug: 'tee',
      status: 'DRAFT',
      description: '<p>Soft</p>',
      publishedAt: null,
    });
    const id = shirt.productId;

    const blocked = await setStatus(id, 'ACTIVE').expect(409);
    expect(error(blocked).code).toBe('PRODUCT_NOT_PUBLISHABLE');
    expect(error(blocked).errors).toEqual([
      'Fill in the specification fabric',
      'Add an active variant',
    ]);

    await call('put', `/products/${id}/specifications`, {
      specifications: [
        {
          attributeId: fabric.attributeId,
          optionIds: [fabric.options[0].optionId],
        },
      ],
    }).expect(200);
    await call('post', `/products/${id}/variants/generate`, {
      axes: [colour.attributeId],
      variants: colour.options.map((option, i) => ({
        optionIds: [option.optionId],
        sku: `TEE-${i + 1}`,
      })),
    }).expect(201);
    const [red, blue] = await variantIds(id);

    const unpriced = await setStatus(id, 'ACTIVE').expect(409);
    expect(error(unpriced).errors).toEqual([
      'Set the price of TEE-1',
      'Set the price of TEE-2',
    ]);
    await price(id, red, '300');
    await price(id, blue, '350');
    const live = data<Product>(await setStatus(id, 'ACTIVE').expect(200));
    expect(live.publishedAt).not.toBeNull();

    await receive(red, 10);
    await call('put', `/inventory/${red}/settings`, {
      lowStockThreshold: 2,
    }).expect(200);
    await call('post', `/products/${id}/images`, {
      url: 'https://example.test/tee.jpg',
    }).expect(201);

    const list = await call(
      'get',
      `/products?brandId=${acme.brandId}&categoryId=${clothes.categoryId}`,
    ).expect(200);
    expect(data<Page<ListItem>>(list).items).toEqual([
      expect.objectContaining({
        name: 'Tee',
        variantCount: 2,
        minPrice: '300.00',
        maxPrice: '350.00',
        availableQty: 10,
        imageUrl: 'https://example.test/tee.jpg',
      }),
    ]);
    // Costs are for the price routes only.
    const detail = await call('get', `/products/${id}`).expect(200);
    expect(JSON.stringify([list.body, detail.body])).not.toContain('1.23');

    const report = await call('get', '/inventory/low-stock').expect(200);
    expect(data<Page<{ sku: string; status: string }>>(report).items).toEqual([
      expect.objectContaining({ sku: 'TEE-2', status: 'OUT_OF_STOCK' }),
    ]);
    const filtered = await call(
      'get',
      `/inventory?categoryId=${clothes.categoryId}&sortBy=availableQty&sortOrder=desc`,
    ).expect(200);
    expect(
      data<Page<{ sku: string }>>(filtered).items.map((i) => i.sku),
    ).toEqual(['TEE-1', 'TEE-2']);

    // An active product keeps what publishing needed.
    const stripped = await call('put', `/products/${id}`, {
      name: 'Tee',
      productType: 'VARIABLE',
    }).expect(409);
    expect(error(stripped).code).toBe('PRODUCT_AXES_NEED_CATEGORY');
  });

  it('manages brands', async () => {
    const first = await brand('Matador');
    expect((await brand('Matador')).slug).toBe('matador-2');
    await call('post', '/brands', { name: 'X', slug: 'matador' }).expect(409);
    await call('post', '/brands', { name: 'X', slug: 'Not A Slug' }).expect(
      400,
    );
    await call('post', '/brands', { name: ' ' }).expect(400);
    await call('post', '/brands', {
      name: 'X',
      imageUrl: 'http://example.test/a.png',
    }).expect(400);

    const path = `/brands/${first.brandId}`;
    await call('put', path, { name: 'Matador Ltd' }).expect(200);
    await call('patch', `${path}/status`, { status: 'INACTIVE' }).expect(200);
    expect(data(await call('get', path).expect(200))).toMatchObject({
      name: 'Matador Ltd',
      slug: 'matador',
      status: 'INACTIVE',
    });
    const found = await call(
      'get',
      '/brands?search=mata&sortBy=name&sortOrder=desc&pageSize=1',
    ).expect(200);
    expect(data<Page<unknown>>(found).totalCount).toBe(2);

    const pen = await simple('Pen', 'PEN-1', { brandId: first.brandId });
    const used = await call('delete', path).expect(409);
    expect(error(used).code).toBe('BRAND_IN_USE');
    await call('delete', `/products/${pen.productId}`).expect(200);
    await call('delete', path).expect(200);
    await call('get', path).expect(404);
  });

  it('manages the category tree', async () => {
    const root = await category('Stationery');
    const child = await category('Pens', root.categoryId);
    const rootPath = `/categories/${root.categoryId}`;

    const loop = await call('put', rootPath, {
      name: 'Stationery',
      parentId: child.categoryId,
    }).expect(409);
    expect(error(loop).code).toBe('CATEGORY_LOOP');
    await call('post', '/categories', { name: 'X', parentId: 999 }).expect(404);

    const tops = await call('get', '/categories?parentId=0').expect(200);
    expect(data<Page<unknown>>(tops).totalCount).toBe(1);
    const children = await call(
      'get',
      `/categories?parentId=${root.categoryId}`,
    ).expect(200);
    expect(data<Page<{ parentId: number }>>(children).items).toEqual([
      expect.objectContaining({ parentId: root.categoryId }),
    ]);

    await call('delete', rootPath).expect(409);
    await call('delete', `/categories/${child.categoryId}`).expect(200);
    await call('delete', rootPath).expect(200);
  });

  it('creates, changes and deletes simple products', async () => {
    await call('post', '/products', { name: 'Pen' }).expect(400);
    await call('post', '/products', {
      name: 'Pen',
      productType: 'VARIABLE',
      variant: { sku: 'X' },
    }).expect(400);
    await call('post', '/products', {
      name: 'Pen',
      variant: { sku: 'X', price: { regularPrice: '5', salePrice: '6' } },
    }).expect(400);

    const pen = await simple('Gel Pen', 'GEL-1', { tags: ['ink', 'ink'] });
    expect(await variantIds(pen.productId)).toHaveLength(1);

    // A failure leaves no half-made product behind.
    const clash = await call('post', '/products', {
      name: 'Other',
      variant: { sku: 'gel-1' },
    }).expect(409);
    expect(error(clash).code).toBe('VARIANT_SKU_IN_USE');
    expect(await names('')).toEqual(['Gel Pen']);

    const path = `/products/${pen.productId}`;
    const renamed = data<Product>(
      await call('put', path, { name: 'Gel Pen', slug: 'gel-pen-blue' }).expect(
        200,
      ),
    );
    expect(renamed.slug).toBe('gel-pen-blue');
    // The old slug stays reserved for redirects.
    await call('post', '/products', {
      name: 'New',
      slug: 'gel-pen',
      variant: { sku: 'NEW-1' },
    }).expect(409);
    expect((await simple('Gel Pen', 'GEL-2')).slug).toBe('gel-pen-2');

    await call('delete', path).expect(200);
    await call('get', path).expect(404);
    await call('post', '/products', {
      name: 'Again',
      variant: { sku: 'GEL-1' },
    }).expect(409);
  });

  it('keeps the status rules', async () => {
    const stationery = await category('Stationery');
    const pen = await simple('Pen', 'PEN-1', {
      categoryIds: [stationery.categoryId],
      variant: { sku: 'PEN-1', price: { regularPrice: '10' } },
    });
    const published = data<Product>(
      await setStatus(pen.productId, 'ACTIVE').expect(200),
    );

    const stripped = await call('put', `/products/${pen.productId}`, {
      name: 'Pen',
      categoryIds: [],
    }).expect(409);
    expect(error(stripped).errors).toEqual(['Add a category']);

    await setStatus(pen.productId, 'ARCHIVED').expect(200);
    await setStatus(pen.productId, 'DRAFT').expect(200);
    const again = data<Product>(
      await setStatus(pen.productId, 'ACTIVE').expect(200),
    );
    expect(again.publishedAt).toBe(published.publishedAt);
    await setStatus(pen.productId, 'GONE').expect(400);

    const type = await call('put', `/products/${pen.productId}`, {
      name: 'Pen',
      productType: 'VARIABLE',
      categoryIds: [stationery.categoryId],
    }).expect(409);
    expect(error(type).code).toBe('PRODUCT_HAS_VARIANTS');

    // Held stock keeps the product.
    const [variant] = await variantIds(pen.productId);
    await receive(variant, 2);
    const reservations = store.app.get(ReservationsService);
    await reservations.reserve({
      reference: 'r1',
      items: [{ variantId: variant, quantity: 1 }],
    });
    const held = await call('delete', `/products/${pen.productId}`).expect(409);
    expect(error(held).code).toBe('PRODUCT_HAS_RESERVATIONS');
    await reservations.release('r1');
    await call('delete', `/products/${pen.productId}`).expect(200);
  });

  it('searches, filters, sorts and pages products', async () => {
    const stationery = await category('Stationery');
    await simple('Banana notebook', 'NOTE-9', {
      categoryIds: [stationery.categoryId],
    });
    await simple('Apple pen', 'PEN-7');
    await create('/products', { name: 'Cherry', productType: 'VARIABLE' });

    expect(await names('search=apple')).toEqual(['Apple pen']);
    expect(await names('search=note-9')).toEqual(['Banana notebook']);
    expect(await names('sortBy=name')).toEqual([
      'Apple pen',
      'Banana notebook',
      'Cherry',
    ]);
    expect(await names('')).toEqual(['Cherry', 'Apple pen', 'Banana notebook']);
    expect(await names('productType=VARIABLE')).toEqual(['Cherry']);
    expect(await names(`categoryId=${stationery.categoryId}`)).toEqual([
      'Banana notebook',
    ]);
    expect(await names('status=ACTIVE')).toEqual([]);
    expect(await names('sortBy=name&pageSize=1&pageNumber=2')).toEqual([
      'Banana notebook',
    ]);
    await call('get', '/products?sortBy=price').expect(400);
    await call('get', '/products?pageSize=101').expect(400);
    await call('get', '/attributes?sortBy=key&sortOrder=desc').expect(200);
  });

  it('keeps one primary product image', async () => {
    const pen = await simple('Pen', 'PEN-1');
    const path = `/products/${pen.productId}/images`;
    type Image = { imageId: number; isPrimary: boolean };
    const add = (file: string, isPrimary?: boolean) =>
      create<Image[]>(path, {
        url: `https://example.test/${file}`,
        isPrimary,
      });

    await add('a.jpg');
    const two = await add('b.jpg', true);
    expect(two.map((i) => i.isPrimary)).toEqual([false, true]);
    const left = await call('delete', `${path}/${two[1].imageId}`).expect(200);
    expect(data<Image[]>(left)).toEqual([
      expect.objectContaining({ isPrimary: true }),
    ]);
    await call('delete', `${path}/999999`).expect(404);
  });

  it('never leaves a product with a deleted brand', async () => {
    for (let round = 0; round < 5; round++) {
      const { brandId } = await brand(`Brand ${round}`);
      const [made, removed] = await Promise.all([
        call('post', '/products', {
          name: `Item ${round}`,
          brandId,
          variant: { sku: `RACE-${round}` },
        }),
        call('delete', `/brands/${brandId}`),
      ]);
      // Exactly one of them wins.
      expect([
        [201, 409],
        [404, 200],
      ]).toContainEqual([made.status, removed.status]);
    }
  });
});
