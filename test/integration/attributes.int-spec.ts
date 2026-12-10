import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  catalogCategories,
  catalogProductAttributeValues,
  catalogProductCategories,
  catalogProducts,
  catalogProductVariantAxes,
} from '../../src/database/schema/product-catalog.js';
import { TestApp } from './support/test-app.js';

const BASE = '/admin/catalog';

interface Attribute {
  attributeId: number;
  options: { optionId: number; value: string }[];
}

describe('Product attributes and specifications', () => {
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
    // Registering an administrator needs the delivery directory.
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

  async function create(
    key: string,
    inputType: string,
    extra: object = {},
  ): Promise<Attribute> {
    const res = await call('post', '/attributes', {
      key,
      name: key,
      inputType,
      scope: 'PRODUCT_SPECIFICATION',
      ...extra,
    }).expect(201);
    return (res.body as { data: Attribute }).data;
  }

  async function category(code: number, parentId?: string): Promise<string> {
    const id = randomUUID();
    await store.db.insert(catalogCategories).values({
      id,
      code,
      parentId,
      name: `Category ${code}`,
      slug: `category-${code}`,
    });
    return id;
  }

  async function product(code: number, categoryId: string): Promise<string> {
    const id = randomUUID();
    await store.db.insert(catalogProducts).values({
      id,
      code,
      name: 'Cleanser',
      slug: `cleanser-${code}`,
    });
    await store.db
      .insert(catalogProductCategories)
      .values({ productId: id, categoryId, isPrimary: true });
    return id;
  }

  const assign = (categoryId: number, a: Attribute, settings: object = {}) =>
    call(
      'put',
      `/categories/${categoryId}/attributes/${a.attributeId}`,
      settings,
    ).expect(200);

  const save = (specifications: object[], productId = 1) =>
    call('put', `/products/${productId}/specifications`, { specifications });

  it('is for administrators only', async () => {
    await store.call('get', `${BASE}/attributes`).expect(401);
    const customer = await store.customer(1);
    await store
      .call('get', `${BASE}/attributes`, { token: customer })
      .expect(403);
  });

  it('creates, lists, changes and deletes attributes and options', async () => {
    const color = await create('color', 'SELECT', {
      scope: 'VARIANT_OPTION',
      options: [{ value: 'Blue', swatchHex: '#0000FF' }, { value: 'Red' }],
    });
    expect(color.options.map((o) => o.value)).toEqual(['Blue', 'Red']);
    await create('ram', 'NUMBER', { unit: 'GB' });

    const list = await call(
      'get',
      '/attributes?scope=VARIANT_OPTION&search=col',
    ).expect(200);
    expect(list.body).toMatchObject({
      data: { totalCount: 1, items: [{ key: 'color' }] },
    });

    const url = `/attributes/${color.attributeId}`;
    await call('put', url, { name: 'Colour' }).expect(200);
    await call('post', `${url}/options`, { value: 'Green' }).expect(201);
    await call('put', `${url}/options/${color.options[0].optionId}`, {
      value: 'Navy',
    }).expect(200);
    const after = await call(
      'delete',
      `${url}/options/${color.options[1].optionId}`,
    ).expect(200);
    expect(after.body).toMatchObject({ data: { name: 'Colour' } });
    expect(
      (after.body as { data: Attribute }).data.options.map((o) => o.value),
    ).toEqual(['Navy', 'Green']);

    await call('delete', url).expect(200);
    await call('get', url).expect(404);
  });

  it('refuses duplicates and impossible definitions', async () => {
    const skin = await create('skin_type', 'MULTI_SELECT', {
      options: [{ value: 'Dry' }],
    });
    const form = { name: 'x', scope: 'PRODUCT_SPECIFICATION' };

    const key = await call('post', '/attributes', {
      ...form,
      key: 'skin_type',
      inputType: 'TEXT',
    }).expect(409);
    expect(key.body).toMatchObject({ code: 'ATTRIBUTE_KEY_IN_USE' });

    await call('post', `/attributes/${skin.attributeId}/options`, {
      value: 'DRY',
    }).expect(409);
    await call('post', '/attributes', {
      ...form,
      key: 'volume',
      inputType: 'NUMBER',
      scope: 'VARIANT_OPTION',
    }).expect(400);
    await call('post', '/attributes', {
      ...form,
      key: 'material',
      inputType: 'TEXT',
      options: [{ value: 'Cotton' }],
    }).expect(400);
    // Type and scope are fixed.
    await call('put', `/attributes/${skin.attributeId}`, {
      name: 'x',
      inputType: 'TEXT',
    }).expect(400);
  });

  it('lets a category inherit and override its parent', async () => {
    const parent = await category(1);
    await category(2, parent);
    const brand = await create('origin', 'TEXT');
    const size = await create('size', 'SELECT', { scope: 'VARIANT_OPTION' });
    await assign(1, brand, { isRequired: true });
    await assign(1, size, { displayOrder: 5 });
    await assign(2, brand, { isFilterable: true, displayOrder: 1 });

    const res = await call('get', '/categories/2/attributes').expect(200);

    expect((res.body as { data: object[] }).data).toEqual([
      expect.objectContaining({
        key: 'origin',
        isRequired: false,
        isFilterable: true,
        isVariantGenerating: false,
        inherited: false,
      }),
      expect.objectContaining({
        key: 'size',
        isVariantGenerating: true,
        inherited: true,
        sourceCategoryId: 1,
      }),
    ]);
    await call('delete', `/categories/2/attributes/${size.attributeId}`).expect(
      404,
    );
  });

  it('saves typed specifications and reports every problem', async () => {
    const parent = await category(1);
    await product(1, await category(2, parent));
    const ram = await create('ram', 'NUMBER', { unit: 'GB' });
    const touch = await create('touch', 'BOOLEAN');
    const skin = await create('skin_type', 'MULTI_SELECT', {
      options: [{ value: 'Dry' }, { value: 'Oily' }],
    });
    const size = await create('size', 'SELECT', { scope: 'VARIANT_OPTION' });
    await assign(1, ram, { isRequired: true });
    for (const a of [touch, skin, size]) await assign(2, a);
    const optionIds = skin.options.map((o) => o.optionId);

    const saved = await save([
      { attributeId: ram.attributeId, numberValue: 8.5 },
      { attributeId: touch.attributeId, booleanValue: true },
      { attributeId: skin.attributeId, optionIds },
    ]).expect(200);

    expect((saved.body as { data: object[] }).data).toMatchObject([
      { key: 'ram', numberValue: 8.5, unit: 'GB', options: [] },
      { key: 'touch', booleanValue: true },
      { key: 'skin_type', options: [{ value: 'Dry' }, { value: 'Oily' }] },
    ]);

    const refused = await save([
      { attributeId: touch.attributeId, textValue: 'yes' },
      { attributeId: size.attributeId, optionIds: [1] },
    ]).expect(400);
    expect(refused.body).toMatchObject({
      code: 'SPECIFICATIONS_INVALID',
      errors: [
        'touch (BOOLEAN) takes booleanValue only',
        'size is a variant option, not a specification',
        'ram is required',
      ],
    });
    const kept = await call('get', '/products/1/specifications').expect(200);
    expect((kept.body as { data: object[] }).data).toHaveLength(3);

    // Everything in use is protected, and the unit is now fixed.
    await call('delete', `/attributes/${ram.attributeId}`).expect(409);
    await call(
      'delete',
      `/attributes/${skin.attributeId}/options/${optionIds[0]}`,
    ).expect(409);
    await call('put', `/attributes/${ram.attributeId}`, {
      name: 'RAM',
      unit: 'MB',
    }).expect(409);
  });

  it('keeps one list when the same product is saved at once', async () => {
    await product(1, await category(1));
    const note = await create('note', 'TEXT');
    await assign(1, note);

    const results = await Promise.all(
      ['a', 'b', 'c', 'd'].map((textValue) =>
        save([{ attributeId: note.attributeId, textValue }]),
      ),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const rows = await store.db.select().from(catalogProductAttributeValues);
    expect(rows).toHaveLength(1);
  });

  it('keeps specifications and variant options apart in the database', async () => {
    const productId = await product(1, await category(1));
    await create('color', 'SELECT', { scope: 'VARIANT_OPTION' });
    await create('origin', 'TEXT');
    const ids = await store.db.execute(
      sql`select id, key from catalog.attribute_definitions`,
    );
    const idOf = (key: string) =>
      (ids as { rows: { id: string; key: string }[] }).rows.find(
        (row) => row.key === key,
      )!.id;

    await expect(
      store.db.insert(catalogProductAttributeValues).values({
        productId,
        attributeId: idOf('color'),
        inputType: 'TEXT',
        valueText: 'Blue',
      }),
    ).rejects.toThrow();
    await expect(
      store.db
        .insert(catalogProductVariantAxes)
        .values({ productId, attributeId: idOf('origin') }),
    ).rejects.toThrow();
  });
});
