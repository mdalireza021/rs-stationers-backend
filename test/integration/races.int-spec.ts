import { and, count, eq, sql } from 'drizzle-orm';
import { customers } from '../../src/database/schema/customer.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import {
  type Body,
  ok,
  PASSWORD,
  statuses,
  TestApp,
} from './support/test-app.js';

const ERASER = 1003;
const GUEST_DEVICE = 'integration-guest-0001';

/**
 * Requests that race for the same customer, cart or wishlist line. Each test
 * here shows a finding of the Phase 1–9 review; an `it.fails` one fails until
 * the batch named fixes it, which turns it into `it`.
 */
describe('Racing requests against PostgreSQL', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    await store.insertProducts(eraser());
  });

  // Finding B2, fixed in batch B: each attempt is counted, in one write,
  // before its password is checked.
  it('locks sign-in after exactly 5 wrong passwords sent at once', async () => {
    await store.customer(1);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        store.login('customer1@example.com', 'wrong-password'),
      ),
    );

    expect(responses.map((r) => r.status).sort()).toEqual([
      ...Array<number>(5).fill(401),
      ...Array<number>(15).fill(429),
    ]);
    for (const locked of responses.filter((r) => r.status === 429)) {
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(890);
    }
    // The right password waits for the lockout too.
    await store.login('customer1@example.com', PASSWORD).expect(429);
  });

  it('lets the right password through, clearing the count, while wrong ones race', async () => {
    await store.customer(1);

    const codes = await statuses([
      ...Array.from({ length: 3 }, () =>
        store.login('customer1@example.com', 'wrong-password'),
      ),
      store.login('customer1@example.com', PASSWORD),
    ]);

    expect(codes).toEqual([200, 401, 401, 401]);
    // Fewer than 5 in a row: sign-in is never locked.
    await store.login('customer1@example.com', PASSWORD).expect(ok);
  });

  // Finding B8, fixed in batch B: each change reads the administrators after
  // writing the shared roster counter, so the second one sees the first.
  it.each([
    ['take the role from', '/roles', { roles: ['Registered'] }],
    ['deactivate', '/active', { active: false }],
  ])(
    'never lets two administrators %s each other at once',
    async (_change, route, body) => {
      const tokens = [await store.admin(1), await store.admin(2)];
      const ids = await Promise.all(
        [1, 2].map(async (n) => {
          const [found] = await store.db
            .select({ id: customers.customerId })
            .from(customers)
            .where(eq(customers.email, `customer${n}@example.com`));
          return found.id;
        }),
      );

      const codes = await statuses([
        store
          .call('put', `/admin/customers/${ids[1]}${route}`, {
            token: tokens[0],
          })
          .send(body),
        store
          .call('put', `/admin/customers/${ids[0]}${route}`, {
            token: tokens[1],
          })
          .send(body),
      ]);

      // The second is refused: 409 if it got past the permission check
      // before the first committed, 403 after.
      expect(codes[0]).toBe(200);
      expect([403, 409]).toContain(codes[1]);
      const [admins] = await store.db
        .select({ value: count() })
        .from(customers)
        .where(
          and(
            sql`'Administrators' = any(${customers.roles})`,
            eq(customers.active, true),
          ),
        );
      expect(admins.value).toBe(1);
    },
  );

  // Finding D2, fixed in batch D: each guest line is taken and merged in one
  // transaction, so a sign-in that read it too finds it gone.
  it('moves the guest cart once when the customer signs in twice at once', async () => {
    await store.customer(1, 'integration-device-of-customer-1');
    await store.addToCart(undefined, ERASER, 2, GUEST_DEVICE).expect(ok);

    const signIns = await Promise.all(
      Array.from({ length: 5 }, () =>
        store.login('customer1@example.com', PASSWORD, GUEST_DEVICE),
      ),
    );

    for (const res of signIns) ok(res);
    const token = (signIns[0].body as Body).Data!.Token as string;
    expect(await store.cartQuantities(token)).toEqual({ [ERASER]: 2 });
  });

  // Finding D3, fixed in batch D: the line is added to the cart and taken
  // from the wishlist in one transaction, so it moves once.
  it('moves a wishlist line to the cart once, however many requests race', async () => {
    const token = await store.customer(1);
    await store
      .call('post', '/wishlist/items', { token })
      .send({ Data: { ProductId: ERASER, Quantity: 1, Attributes: [] } })
      .expect(ok);
    const wishlist = await store.call('get', '/wishlist', { token }).expect(ok);
    const itemId = (wishlist.body as { Data: { Items: { Id: string }[] } }).Data
      .Items[0].Id;

    const moves = await statuses(
      // More requests than pool connections: none may wait for a second one.
      Array.from({ length: 12 }, () =>
        store.call('post', `/wishlist/items/${itemId}/movetocart`, { token }),
      ),
    );

    // One moved it; the others found it gone.
    expect(moves).toEqual([200, ...Array<number>(11).fill(404)]);
    expect(await store.cartQuantities(token)).toEqual({ [ERASER]: 1 });
  });

  it('moves a cart line to the wishlist once, however many requests race', async () => {
    const token = await store.customer(1);
    await store
      .call('post', '/shoppingcart/items', { token })
      .send({ Data: { ProductId: ERASER, Quantity: 2, Attributes: [] } })
      .expect(ok);
    const cart = await store.call('get', '/shoppingcart', { token }).expect(ok);
    const itemId = (cart.body as { Data: { Items: { Id: string }[] } }).Data
      .Items[0].Id;

    const moves = await statuses(
      Array.from({ length: 12 }, () =>
        store.call('post', `/shoppingcart/items/${itemId}/movetowishlist`, {
          token,
        }),
      ),
    );

    expect(moves).toEqual([200, ...Array<number>(11).fill(404)]);
    expect(await store.cartQuantities(token)).toEqual({});
    const wishlist = await store.call('get', '/wishlist', { token }).expect(ok);
    expect(wishlist.body).toMatchObject({
      Data: { Items: [{ ProductId: ERASER, Quantity: 2 }] },
    });
  });
});
