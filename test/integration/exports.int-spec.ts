import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { eraser, sneaker } from '../fixtures/catalog.fixtures.js';
import { ok, TestApp } from './support/test-app.js';

/** The CSV exports against MongoDB: their filters and the fields they read. */
describe('Admin exports against MongoDB', () => {
  let store: TestApp;
  let admin: string;

  const exported = async (path: string): Promise<string[]> => {
    const res = await store
      .call('get', `/admin/${path}`, { token: admin })
      .expect(ok);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    return res.text.replace(/^\uFEFF/, '').split('\r\n');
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
  });

  it('exports orders, products and customers with only the fields they list', async () => {
    await store
      .model<Product>(Product.name)
      .create([eraser({ stockQuantity: 10 }), sneaker()]);
    const token = await store.customer(1);
    await store.addToCart(token, 1003, 2).expect(ok);
    await store.confirm(token, 'order-key-1').expect(ok);

    const orders = await exported('orders/export?orderStatus=Pending');
    expect(orders).toHaveLength(3);
    expect(orders[1]).toMatch(/^\d+,[^,]+,[^,]+,\d+,[^,]*,Pending,Pending,/);
    expect(orders[1]).toContain(',2,2 × Dust-Free Eraser,30,');
    expect(await exported('orders/export?orderStatus=Complete')).toHaveLength(
      2,
    );

    const stock = sneaker().combinations.reduce(
      (sum, combination) => sum + combination.stockQuantity,
      0,
    );
    const products = await exported('products/export');
    expect(products).toHaveLength(4);
    expect(products[1]).toMatch(/^1003,Dust-Free Eraser,/);
    expect(products[1]).toContain(',8,,');
    expect(products[2]).toMatch(/^1001,Classic Canvas Sneaker,/);
    expect(products[2]).toContain(`,${stock},`);

    const customers = await exported('customers/export?q=1');
    expect(customers[0]).toBe(
      'customerId,email,firstName,lastName,phone,gender,dateOfBirth,districtId,cityId,newsletter,roles,active,deleted,deletedAt,createdAt',
    );
    expect(customers.join('\n')).not.toMatch(/\$2[aby]\$|password/i);
    expect(customers.slice(1, -1).length).toBeGreaterThan(0);
  });
});
