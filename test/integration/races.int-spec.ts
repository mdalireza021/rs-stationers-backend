import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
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
 * here shows a finding of the Phase 1–9 review and fails until the batch named
 * fixes it; that batch turns `it.fails` into `it`.
 */
describe('Racing requests against MongoDB', () => {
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
    await store.model<Product>(Product.name).create(eraser());
  });

  // Finding B2, fixed in batch B: every attempt reads the counter before any
  // of them records a failure, so all 20 get to try a password.
  it.fails(
    'locks sign-in after exactly 5 wrong passwords sent at once',
    async () => {
      await store.customer(1);

      const codes = await statuses(
        Array.from({ length: 20 }, () =>
          store.login('customer1@example.com', 'wrong-password'),
        ),
      );

      expect(codes).toEqual([
        ...Array<number>(5).fill(401),
        ...Array<number>(15).fill(429),
      ]);
    },
  );

  // Finding D2, fixed in batch D: each sign-in reads the guest lines before
  // any of them deletes them, so each adds them to the customer's cart.
  it.fails(
    'moves the guest cart once when the customer signs in twice at once',
    async () => {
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
    },
  );

  // Finding D3, fixed in batch D: each request adds the line to the cart
  // before any of them removes it from the wishlist.
  it.fails(
    'moves a wishlist line to the cart once, however many requests race',
    async () => {
      const token = await store.customer(1);
      await store
        .call('post', '/wishlist/items', { token })
        .send({ Data: { ProductId: ERASER, Quantity: 1, Attributes: [] } })
        .expect(ok);
      const wishlist = await store
        .call('get', '/wishlist', { token })
        .expect(ok);
      const itemId = (wishlist.body as { Data: { Items: { Id: string }[] } })
        .Data.Items[0].Id;

      await Promise.all(
        Array.from({ length: 5 }, () =>
          store.call('post', `/wishlist/items/${itemId}/movetocart`, { token }),
        ),
      );

      expect(await store.cartQuantities(token)).toEqual({ [ERASER]: 1 });
    },
  );
});
