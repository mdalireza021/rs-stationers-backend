import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { Order } from '../../src/modules/order/schemas/order.schema.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, statuses, TestApp } from './support/test-app.js';

const ERASER = 1003;

/** Order edits against MongoDB: stock and versions under racing requests. */
describe('Order edits against MongoDB', () => {
  let store: TestApp;
  let admin: string;
  const stockOf = async () =>
    (await store
      .model<Product>(Product.name)
      .findOne({ productId: ERASER })
      .lean()
      .exec())!.stockQuantity;
  const orderOf = async (orderId: number) =>
    (await store.model<Order>(Order.name).findOne({ orderId }).lean().exec())!;

  /** Customer `n` orders `quantity` erasers; returns the order's id. */
  const placeOrder = async (n: number, quantity: number): Promise<number> => {
    const token = await store.customer(n);
    await store.addToCart(token, ERASER, quantity).expect(ok);
    const res = await store.confirm(token, `order-key-${n}`).expect(ok);
    return (res.body as { Data: { OrderId: number } }).Data.OrderId;
  };

  const editItems = (orderId: number, updatedAt: Date, quantity: number) =>
    store.call('put', `/admin/orders/${orderId}/items`, { token: admin }).send({
      updatedAt: updatedAt.toISOString(),
      items: [{ productId: ERASER, quantity }],
    });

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

  it('gives the last unit to one of an edit and a checkout racing for it', async () => {
    await store
      .model<Product>(Product.name)
      .create(eraser({ stockQuantity: 2 }));
    const orderId = await placeOrder(1, 1);
    const shopper = await store.customer(2);
    await store.addToCart(shopper, ERASER, 1).expect(ok);
    const { updatedAt } = await orderOf(orderId);

    const responses = await Promise.all([
      editItems(orderId, updatedAt!, 2),
      store.confirm(shopper, 'order-key-2'),
    ]);

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    for (const refused of responses.filter((r) => r.status !== 200)) {
      expect([400, 409]).toContain(refused.status);
    }
    expect(await stockOf()).toBe(0);
  });

  it('puts back the edited quantities when the order is then cancelled', async () => {
    await store
      .model<Product>(Product.name)
      .create(eraser({ stockQuantity: 10 }));
    const orderId = await placeOrder(1, 2);
    expect(await stockOf()).toBe(8);

    await editItems(orderId, (await orderOf(orderId)).updatedAt!, 5).expect(ok);
    expect(await stockOf()).toBe(5);

    await store
      .call('post', `/admin/orders/${orderId}/cancel`, { token: admin })
      .expect(ok);
    expect(await stockOf()).toBe(10);
  });

  it('saves one of two edits of the same version', async () => {
    await store
      .model<Product>(Product.name)
      .create(eraser({ stockQuantity: 10 }));
    const orderId = await placeOrder(1, 2);
    const { updatedAt } = await orderOf(orderId);

    const codes = await statuses([
      editItems(orderId, updatedAt!, 3),
      editItems(orderId, updatedAt!, 6),
    ]);

    expect(codes).toEqual([200, 409]);
    const [item] = (await orderOf(orderId)).items;
    // Whichever won, the stock matches it.
    expect(await stockOf()).toBe(10 - item.quantity);
    expect([3, 6]).toContain(item.quantity);
  });
});
