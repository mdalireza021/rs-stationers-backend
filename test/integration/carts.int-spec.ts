import type { Model } from 'mongoose';
import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { ShoppingCartItem } from '../../src/modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import { GUEST_CART_TTL_MS } from '../../src/modules/shopping-cart/shopping-cart.repository.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, TestApp } from './support/test-app.js';

const ERASER = 1003;
const DAY_MS = 24 * 60 * 60 * 1000;

interface OwnerList {
  ownerType: string;
  customerId: number | null;
  deviceIdHint: string | null;
  lineCount: number;
  totalQuantity: number;
  subTotal: number;
}

/** Current carts and guest cart clean-up against MongoDB. */
describe('Admin carts against MongoDB', () => {
  let store: TestApp;
  let admin: string;
  let lines: Model<ShoppingCartItem>;

  beforeAll(async () => {
    store = await TestApp.start();
    lines = store.model<ShoppingCartItem>(ShoppingCartItem.name);
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    await store.model<Product>(Product.name).create(eraser());
    admin = await store.admin(9);
  });

  const list = async (query: string): Promise<OwnerList[]> => {
    const res = await store
      .call(
        'get',
        `/admin/shopping-carts?shoppingCartType=ShoppingCart${query}`,
        {
          token: admin,
        },
      )
      .expect(200);
    return (res.body as { data: { items: OwnerList[] } }).data.items;
  };

  it('groups the lines by owner, newest change first', async () => {
    const shopper = await store.customer(3);
    await store.addToCart(shopper, ERASER, 2).expect(ok);
    await store.addToCart(undefined, ERASER, 1, 'guest-device-0001').expect(ok);

    expect(await list('')).toEqual([
      expect.objectContaining({
        ownerType: 'guest',
        deviceIdHint: 'gues…0001',
        lineCount: 1,
        totalQuantity: 1,
        subTotal: 15,
      }),
      expect.objectContaining({
        ownerType: 'customer',
        lineCount: 1,
        totalQuantity: 2,
        subTotal: 30,
      }),
    ]);
    expect(await list('&ownerType=customer')).toHaveLength(1);
    expect(await list(`&productId=${ERASER}&pageSize=1&pageNumber=2`)).toEqual([
      expect.objectContaining({ ownerType: 'customer' }),
    ]);
    expect(await list('&productId=1')).toEqual([]);
  });

  it("deletes only guests' lines untouched for the given days", async () => {
    const shopper = await store.customer(3);
    await store.addToCart(shopper, ERASER, 1).expect(ok);
    await store.addToCart(undefined, ERASER, 1, 'old-guest-device').expect(ok);
    await store.addToCart(undefined, ERASER, 1, 'new-guest-device').expect(ok);
    // Changed 10 days ago: its expiry was set then.
    await lines
      .updateMany(
        { deviceId: 'old-guest-device' },
        {
          $set: {
            expiresAt: new Date(Date.now() - 10 * DAY_MS + GUEST_CART_TTL_MS),
          },
        },
      )
      .exec();

    const res = await store
      .call('post', '/admin/maintenance/delete-guest-carts', { token: admin })
      .send({ olderThanDays: 7 })
      .expect(200);

    expect((res.body as { data: unknown }).data).toEqual({
      deletedLines: 1,
      deletedCartStates: 0,
    });
    expect(
      (await lines.find().lean().exec()).map((l) => l.owner).sort(),
    ).toEqual(['customer:2', 'guest:new-guest-device']);
  });

  it('lists carts from the type and update index', async () => {
    await lines.createIndexes();
    const explained = (await lines
      .aggregate([
        { $match: { shoppingCartType: 'ShoppingCart' } },
        { $sort: { updatedAt: -1, _id: 1 } },
      ])
      .explain('queryPlanner')) as unknown;

    expect(JSON.stringify(explained)).toContain(
      '"indexName":"shoppingCartType_1_updatedAt_-1"',
    );
  });
});
