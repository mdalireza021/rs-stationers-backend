import { sql } from 'drizzle-orm';
import { TestApp } from './support/test-app.js';

/**
 * The plan PostgreSQL picks for `query` with sequential scans, sorts and bitmap scans
 * discouraged, so that even these empty tables show which index a query can
 * use, and whether an index can deliver the order asked for.
 */
async function planOf(
  store: TestApp,
  query: string,
  { bitmap = false }: { bitmap?: boolean } = {},
): Promise<string> {
  return store.db.transaction(async (tx) => {
    await tx.execute(sql`set local enable_seqscan = off`);
    await tx.execute(sql`set local enable_sort = off`);
    if (!bitmap) await tx.execute(sql`set local enable_bitmapscan = off`);
    const result = await tx.execute(sql.raw(`explain ${query}`));
    const rows = (result as { rows: Record<string, string>[] }).rows;
    return rows.map((row) => Object.values(row)[0]).join('\n');
  });
}

describe('Query plans against PostgreSQL', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  it.each([
    ['email', "email = 'shopper1@example.com'", 'customers_email_uq'],
    ['phone', "phone = '01710000001'", 'customers_phone_uq'],
    [
      'recovery token',
      "password_recovery_token_hash = 'token-hash'",
      'customers_recovery_token_uq',
    ],
  ])(
    'finds a customer by %s through its partial index',
    async (_, condition, index) => {
      // The index is partial: the query must imply its condition.
      const column = condition.split(' ')[0];
      const plan = await planOf(
        store,
        `select * from customers where ${condition} and ${column} > ''`,
      );
      expect(plan).toContain(index);
      expect(plan).not.toContain('Seq Scan');
    },
  );

  it.each([
    ['every order', '', 'orders_created_idx'],
    [
      "a customer's orders",
      'where customer_id = 5',
      'orders_customer_created_idx',
    ],
    [
      'orders by status',
      "where order_status = 'Pending'",
      'orders_status_created_idx',
    ],
  ])(
    'lists %s newest first from an index, without sorting',
    async (_, where, index) => {
      const plan = await planOf(
        store,
        `select * from orders ${where} order by created_at desc, order_id desc limit 10`,
      );

      expect(plan).toContain(index);
      expect(plan).not.toMatch(/\bSort\b/);
    },
  );

  it('lists guest and customer carts from the type and update index', async () => {
    const plan = await planOf(
      store,
      `select * from shopping_cart_items where shopping_cart_type = 'ShoppingCart' order by updated_at desc`,
    );
    expect(plan).toContain('shopping_cart_items_type_updated_idx');
  });

  it('searches products through the full-text index', async () => {
    const plan = await planOf(
      store,
      `select * from products where search_vector @@ to_tsquery('simple', 'eraser')`,
      // A GIN index is read through a bitmap scan.
      { bitmap: true },
    );
    expect(plan).toContain('products_search_idx');
  });
});
