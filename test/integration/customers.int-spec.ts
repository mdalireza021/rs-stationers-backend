import { count, eq } from 'drizzle-orm';
import { shoppingCartItems } from '../../src/database/schema/cart.js';
import { customers } from '../../src/database/schema/customer.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, PASSWORD, statuses, TestApp } from './support/test-app.js';

const form = (email: string, phone: string) => ({
  email,
  firstName: 'Sam',
  lastName: 'Doe',
  phone,
});

/** The customer admin against PostgreSQL: unique contacts, soft delete, roster. */
describe('Customer admin against PostgreSQL', () => {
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

  const create = (body: object, token = admin) =>
    store.call('post', '/admin/customers', { token }).send(body);

  const idOf = async (email: string): Promise<number> =>
    (
      await store.db
        .select({ id: customers.customerId })
        .from(customers)
        .where(eq(customers.email, email))
    )[0].id;

  it('gives an email to only one of two customers created at once', async () => {
    const codes = await statuses([
      create(form('sam@example.com', '+8801800000001')),
      create(form('SAM@example.com', '+8801800000002')),
    ]);

    expect(codes).toEqual([201, 409]);
  });

  it('deletes in one write, freeing the email and phone for a new account', async () => {
    const created = await create({
      ...form('sam@example.com', '+8801800000001'),
      password: PASSWORD,
    }).expect(201);
    const { customerId } = (created.body as { data: { customerId: number } })
      .data;

    await store
      .call('delete', `/admin/customers/${customerId}`, { token: admin })
      .expect(200);

    const [stored] = await store.db
      .select()
      .from(customers)
      .where(eq(customers.customerId, customerId));
    expect(stored).toMatchObject({
      deleted: true,
      email: null,
      phone: null,
      deletedEmail: 'sam@example.com',
      deletedPhone: '+8801800000001',
      passwordHash: null,
      active: false,
      tokenVersion: 1,
      addresses: [],
    });
    await store.login('sam@example.com', PASSWORD).expect(401);
    await create(form('sam@example.com', '+8801800000001')).expect(201);
  });

  it('keeps an administrator when two delete each other at once', async () => {
    const other = await store.admin(8);
    const [nine, eight] = await Promise.all([
      idOf('customer9@example.com'),
      idOf('customer8@example.com'),
    ]);

    const codes = await statuses([
      store.call('delete', `/admin/customers/${eight}`, { token: admin }),
      store.call('delete', `/admin/customers/${nine}`, { token: other }),
    ]);

    // The second either finds its own account deleted (401) or is refused
    // as the last administrator (409).
    expect(codes[0]).toBe(200);
    expect([401, 409]).toContain(codes[1]);
    const [live] = await store.db
      .select({ value: count() })
      .from(customers)
      .where(eq(customers.deleted, false));
    expect(live.value).toBe(1);
  });

  it("empties the deleted customer's cart", async () => {
    await store.insertProducts(eraser());
    const shopper = await store.customer(3);
    await store.addToCart(shopper, 1003, 1).expect(ok);
    expect(await store.cartQuantities(shopper)).toEqual({ 1003: 1 });
    const customerId = await idOf('customer3@example.com');

    await store
      .call('delete', `/admin/customers/${customerId}`, { token: admin })
      .expect(200);

    const [lines] = await store.db
      .select({ value: count() })
      .from(shoppingCartItems)
      .where(eq(shoppingCartItems.customerId, customerId));
    expect(lines.value).toBe(0);
  });
});
