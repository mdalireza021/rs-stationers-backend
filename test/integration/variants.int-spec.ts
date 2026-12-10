import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  catalogCategories,
  catalogProductCategories,
  catalogProducts,
  catalogProductVariants,
  catalogVariantPrices,
  type CatalogProductType,
} from '../../src/database/schema/product-catalog.js';
import { TestApp } from './support/test-app.js';

const BASE = '/admin/catalog';

interface Attribute {
  attributeId: number;
  options: { optionId: number; value: string }[];
}

interface Variant {
  variantId: number;
  sku: string;
  status: string;
  isDefault: boolean;
  position: number;
  weightGrams: number | null;
  lengthMm: number | null;
  values: { attributeName: string; value: string }[];
}

interface Combination {
  optionIds: number[];
  sku: string;
  exists: boolean;
  skuTaken: boolean;
}

interface Image {
  imageId: number;
  isPrimary: boolean;
}

interface ErrorBody {
  code: string;
  errors: string[];
}

const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const error = (res: { body: unknown }): ErrorBody => res.body as ErrorBody;

describe('Product variants', () => {
  let store: TestApp;
  let admin: string;
  let categoryId: string;
  let colour: Attribute;
  let size: Attribute;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    // Registering an administrator needs the delivery directory.
    await store.seedStore();
    admin = await store.admin(9);
    categoryId = randomUUID();
    await store.db.insert(catalogCategories).values({
      id: categoryId,
      code: 1,
      name: 'Shirts',
      slug: 'shirts',
    });
    colour = await attribute('color', ['Black', 'White', 'Navy']);
    size = await attribute('size', ['M', 'L', 'XL']);
    await product(1);
  });

  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) => {
    const request = store.call(method, `${BASE}${path}`, { token: admin });
    return body ? request.send(body) : request;
  };

  async function attribute(key: string, values: string[]): Promise<Attribute> {
    const created = data<Attribute>(
      await call('post', '/attributes', {
        key,
        name: key,
        inputType: 'SELECT',
        scope: 'VARIANT_OPTION',
        options: values.map((value) => ({ value })),
      }).expect(201),
    );
    await call(
      'put',
      `/categories/1/attributes/${created.attributeId}`,
      {},
    ).expect(200);
    return created;
  }

  async function product(
    code: number,
    productType: CatalogProductType = 'VARIABLE',
  ): Promise<string> {
    const id = randomUUID();
    await store.db.insert(catalogProducts).values({
      id,
      code,
      name: 'T-Shirt',
      slug: `t-shirt-${code}`,
      productType,
    });
    await store.db
      .insert(catalogProductCategories)
      .values({ productId: id, categoryId, isPrimary: true });
    return id;
  }

  const option = (a: Attribute, value: string) =>
    a.options.find((o) => o.value === value)!.optionId;

  const pick = (c: string, s: string) => [option(colour, c), option(size, s)];

  const selection = (colours: string[], sizes: string[]) => ({
    axes: [
      {
        attributeId: colour.attributeId,
        optionIds: colours.map((v) => option(colour, v)),
      },
      {
        attributeId: size.attributeId,
        optionIds: sizes.map((v) => option(size, v)),
      },
    ],
  });

  const preview = async (colours: string[], sizes: string[], productId = 1) =>
    data<{ total: number; newCount: number; combinations: Combination[] }>(
      await call(
        'post',
        `/products/${productId}/variants/preview`,
        selection(colours, sizes),
      ).expect(200),
    );

  const generate = (
    variants: { sku: string; optionIds: number[] }[],
    productId = 1,
  ) =>
    call('post', `/products/${productId}/variants/generate`, {
      axes: [colour.attributeId, size.attributeId],
      variants: variants.map(({ sku, optionIds }) => ({ sku, optionIds })),
    });

  const list = async (productId = 1) =>
    data<Variant[]>(
      await call('get', `/products/${productId}/variants`).expect(200),
    );

  const create = (body: object, productId = 1) =>
    call('post', `/products/${productId}/variants`, body);

  const setAxes = (axes: object[], productId = 1) =>
    call('put', `/products/${productId}/variant-axes`, { axes });

  const colourOnly = () => setAxes([{ attributeId: colour.attributeId }]);

  it('is for administrators only', async () => {
    const path = `${BASE}/products/1/variants`;
    await store.call('get', path).expect(401);
    const customer = await store.customer(1);
    await store.call('get', path, { token: customer }).expect(403);
  });

  it('previews all nine combinations and saves nothing', async () => {
    const result = await preview(['Black', 'White', 'Navy'], ['M', 'L', 'XL']);
    expect(result.total).toBe(9);
    expect(result.newCount).toBe(9);
    expect(result.combinations[0].sku).toBe('T-SHIRT-1-BLACK-M');
    expect(new Set(result.combinations.map((c) => c.sku)).size).toBe(9);

    expect(await list()).toEqual([]);
    expect(
      data(await call('get', '/products/1/variant-axes').expect(200)),
    ).toEqual([]);
  });

  it('generates the previewed variants, then adds only the new ones', async () => {
    const first = await preview(['Black', 'White'], ['M', 'L']);
    await generate(first.combinations).expect(201);
    const before = await list();
    expect(before).toHaveLength(4);
    expect(before.filter((v) => v.isDefault)).toEqual([before[0]]);
    expect(before[0].values.map((v) => v.value)).toEqual(['Black', 'M']);

    const second = await preview(['Black', 'White', 'Navy'], ['M', 'L', 'XL']);
    expect(second.newCount).toBe(5);
    // Sending everything, with other SKUs for what exists, changes nothing there.
    const res = await generate(
      second.combinations.map((c) => ({
        ...c,
        sku: c.exists ? `OTHER-${c.sku}` : c.sku,
      })),
    ).expect(201);
    const result = data<{ created: Variant[]; skipped: unknown[] }>(res);
    expect(result.created).toHaveLength(5);
    expect(result.skipped).toHaveLength(4);

    const after = await list();
    expect(after).toHaveLength(9);
    expect(after.slice(0, 4)).toEqual(before);
  });

  it('saves all of a generation or none', async () => {
    await generate([{ sku: 'A', optionIds: pick('Black', 'M') }]).expect(201);
    const res = await generate([
      { sku: 'B', optionIds: pick('Black', 'L') },
      { sku: 'a', optionIds: pick('Black', 'XL') },
    ]).expect(409);
    expect(error(res).code).toBe('VARIANT_SKU_IN_USE');
    expect(await list()).toHaveLength(1);

    await generate([
      { sku: 'B', optionIds: pick('White', 'M') },
      { sku: 'C', optionIds: pick('White', 'M') },
    ]).expect(400);
    expect(await list()).toHaveLength(1);
  });

  it('does not duplicate when two generations race', async () => {
    const { combinations } = await preview(['Black', 'White'], ['M', 'L']);
    const results = await Promise.all([
      generate(combinations),
      generate(combinations.map((c) => ({ ...c, sku: `${c.sku}-2` }))),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(await list()).toHaveLength(4);
  });

  it('saves two hundred variants in one request', async () => {
    const many = await attribute(
      'number',
      Array.from({ length: 200 }, (_, i) => `N${i}`),
    );
    const res = await call('post', '/products/1/variants/generate', {
      axes: [many.attributeId],
      variants: many.options.map((o) => ({
        sku: `N-${o.optionId}`,
        optionIds: [o.optionId],
      })),
    }).expect(201);
    expect(data<{ created: unknown[] }>(res).created).toHaveLength(200);
  });

  it('creates and edits variants by hand', async () => {
    await colourOnly().expect(200);
    const created = data<Variant>(
      await create({
        sku: 'BLK',
        barcode: '880123456',
        optionIds: [option(colour, 'Black')],
        weightGrams: 200,
        lengthMm: 300,
        widthMm: 200,
        heightMm: 20,
      }).expect(201),
    );
    expect(created).toMatchObject({
      status: 'ACTIVE',
      isDefault: true,
      weightGrams: 200,
      lengthMm: 300,
    });

    const white = [option(colour, 'White')];
    const same = await create({
      sku: 'BLK2',
      optionIds: [option(colour, 'Black')],
    }).expect(409);
    expect(error(same).code).toBe('VARIANT_COMBINATION_EXISTS');
    const sku = await create({ sku: 'blk', optionIds: white }).expect(409);
    expect(error(sku).code).toBe('VARIANT_SKU_IN_USE');
    const barcode = await create({
      sku: 'WHT',
      barcode: '880123456',
      optionIds: white,
    }).expect(409);
    expect(error(barcode).code).toBe('VARIANT_BARCODE_IN_USE');

    const updated = data<Variant>(
      await call('put', `/products/1/variants/${created.variantId}`, {
        sku: 'BLK-NEW',
        optionIds: [option(colour, 'Navy')],
      }).expect(200),
    );
    expect(updated.sku).toBe('BLK-NEW');
    expect(updated.values.map((v) => v.value)).toEqual(['Navy']);
    expect(updated.weightGrams).toBeNull();

    const off = await call(
      'patch',
      `/products/1/variants/${created.variantId}/status`,
      { status: 'INACTIVE' },
    ).expect(200);
    expect(data<Variant>(off).status).toBe('INACTIVE');
  });

  it('keeps a default and the SKU when a variant is deleted', async () => {
    await colourOnly().expect(200);
    const black = data<Variant>(
      await create({ sku: 'BLK', optionIds: [option(colour, 'Black')] }),
    );
    await create({ sku: 'WHT', optionIds: [option(colour, 'White')] });

    await call('delete', `/products/1/variants/${black.variantId}`).expect(200);
    const left = await list();
    expect(left.map((v) => [v.sku, v.isDefault])).toEqual([['WHT', true]]);

    // The combination is free again; the SKU is not.
    const optionIds = [option(colour, 'Black')];
    await create({ sku: 'BLK', optionIds }).expect(409);
    await create({ sku: 'BLK-2', optionIds, isDefault: true }).expect(201);
    expect((await list()).map((v) => v.isDefault)).toEqual([false, true]);
  });

  it('allows a SIMPLE product one variant without options', async () => {
    await product(2, 'SIMPLE');
    await setAxes([{ attributeId: colour.attributeId }], 2).expect(400);
    await create({ sku: 'ONE' }, 2).expect(201);
    const second = await create({ sku: 'TWO' }, 2).expect(409);
    expect(error(second).code).toBe('SIMPLE_PRODUCT_HAS_VARIANT');
    await call('post', '/products/2/variants/preview', {
      axes: [{ attributeId: colour.attributeId, optionIds: [1] }],
    }).expect(400);
  });

  it('takes only variant options of the product categories as axes', async () => {
    const stray = data<Attribute>(
      await call('post', '/attributes', {
        key: 'stray',
        name: 'stray',
        inputType: 'SELECT',
        scope: 'VARIANT_OPTION',
        options: [{ value: 'x' }],
      }).expect(201),
    );
    const res = await setAxes([{ attributeId: stray.attributeId }]).expect(400);
    expect(error(res).code).toBe('VARIANT_AXES_INVALID');

    await create({ sku: 'EARLY' }).expect(400);
    await colourOnly().expect(200);
    await create({ sku: 'WRONG', optionIds: [option(size, 'M')] }).expect(400);
    await create({ sku: 'NONE' }).expect(400);
    await call('post', '/products/1/variants/preview', {
      axes: [
        {
          attributeId: colour.attributeId,
          optionIds: [option(size, 'M')],
        },
      ],
    }).expect(400);
  });

  it('adds an axis to existing variants but removes none', async () => {
    await colourOnly().expect(200);
    await create({ sku: 'BLK', optionIds: [option(colour, 'Black')] });
    const both = (existingVariantsOptionId?: number) =>
      setAxes([
        { attributeId: colour.attributeId },
        { attributeId: size.attributeId, existingVariantsOptionId },
      ]);

    await both().expect(400);
    await both(option(size, 'M')).expect(200);
    expect((await list())[0].values.map((v) => v.value)).toEqual([
      'Black',
      'M',
    ]);
    // The key was recomputed, so the combination now counts as existing.
    expect((await preview(['Black'], ['M'])).newCount).toBe(0);

    const res = await setAxes([{ attributeId: colour.attributeId }]).expect(
      409,
    );
    expect(error(res).code).toBe('VARIANT_AXES_IN_USE');

    const reordered = await setAxes([
      { attributeId: size.attributeId },
      { attributeId: colour.attributeId },
    ]).expect(200);
    expect(data<{ name: string }[]>(reordered).map((a) => a.name)).toEqual([
      'size',
      'color',
    ]);
  });

  it('keeps an active product sellable', async () => {
    await colourOnly().expect(200);
    const black = data<Variant>(
      await create({ sku: 'BLK', optionIds: [option(colour, 'Black')] }),
    );
    // Publishing needs a price.
    const [row] = await store.db
      .select({ id: catalogProductVariants.id })
      .from(catalogProductVariants);
    await store.db
      .insert(catalogVariantPrices)
      .values({ variantId: row.id, regularPrice: '10.00' });
    await store.db
      .update(catalogProducts)
      .set({ status: 'ACTIVE', publishedAt: new Date() })
      .where(eq(catalogProducts.code, 1));

    const path = `/products/1/variants/${black.variantId}`;
    const off = await call('patch', `${path}/status`, {
      status: 'INACTIVE',
    }).expect(409);
    expect(error(off).code).toBe('LAST_ACTIVE_VARIANT');
    await call('delete', path).expect(409);

    const white = { sku: 'WHT', optionIds: [option(colour, 'White')] };
    const unpriced = await create(white).expect(409);
    expect(error(unpriced).code).toBe('VARIANT_NOT_SELLABLE');
    await create({ ...white, status: 'INACTIVE' }).expect(201);
  });

  it('manages the pictures of a variant', async () => {
    await colourOnly().expect(200);
    const black = data<Variant>(
      await create({ sku: 'BLK', optionIds: [option(colour, 'Black')] }),
    );
    const path = `/products/1/variants/${black.variantId}/images`;
    const add = async (file: string, isPrimary?: boolean) =>
      data<Image[]>(
        await call('post', path, {
          url: `https://example.test/${file}`,
          isPrimary,
        }).expect(201),
      );

    const [first] = await add('a.jpg');
    expect(first.isPrimary).toBe(true);
    const two = await add('b.jpg', true);
    expect(two.map((i) => i.isPrimary)).toEqual([false, true]);

    const left = data<Image[]>(
      await call('delete', `${path}/${two[1].imageId}`).expect(200),
    );
    expect(left).toEqual([expect.objectContaining({ isPrimary: true })]);

    await call('post', path, { url: 'http://example.test/a.jpg' }).expect(400);
    await call('delete', `${path}/999999`).expect(404);
  });
});
