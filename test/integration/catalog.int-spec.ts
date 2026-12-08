import { TestApp } from './support/test-app.js';

describe('Catalog seNames against MongoDB', () => {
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

  /** Creates an item through the admin API and returns its seName. */
  const create = async (
    kind: 'categories' | 'manufacturers' | 'products',
    form: object,
    status = 201,
  ) => {
    const res = await store
      .call('post', `/admin/${kind}`, { token: admin })
      .send(form)
      .expect(status);
    return (res.body as { data: { seName: string; [id: string]: unknown } })
      .data;
  };

  it('numbers seNames across products, categories and brands, deleted ones included', async () => {
    expect((await create('categories', { name: 'Pens' })).seName).toBe('pens');
    const product = await create('products', { name: 'Pens', price: 10 });
    expect(product.seName).toBe('pens-2');
    // Numbering takes the first free number, not the one after the highest.
    expect(
      (await create('manufacturers', { name: 'Pens', seName: 'pens-10' }))
        .seName,
    ).toBe('pens-10');
    expect((await create('manufacturers', { name: 'Pens' })).seName).toBe(
      'pens-3',
    );

    await store
      .call('delete', `/admin/products/${String(product.productId)}`, {
        token: admin,
      })
      .expect(200);
    expect((await create('categories', { name: 'Pens' })).seName).toBe(
      'pens-4',
    );
    // A name that only starts the same is another family.
    expect(
      (await create('categories', { name: 'Pens and pencils' })).seName,
    ).toBe('pens-and-pencils');
  });
});
