import { eq } from 'drizzle-orm';
import { shoppingCartItems } from '../../src/database/schema/cart.js';
import { products } from '../../src/database/schema/catalog.js';
import { orders } from '../../src/database/schema/order.js';
import {
  catalogInventoryMovements as movements,
  catalogStockReservations as reservations,
} from '../../src/database/schema/product-catalog.js';
import { ReservationsService } from '../../src/modules/inventory/reservations.service.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, statuses, TestApp } from './support/test-app.js';

const CATALOG = '/admin/catalog';
const ERASER = 1003;

interface Item {
  Id: number;
  ProductId: number;
  VariantId?: number;
  VariantTitle?: string | null;
  ProductName: string;
  Sku: string;
  AttributeInfo: string;
  SelectedAttributes?: { Name: string; Value: string }[];
  UnitPrice: number | null;
  RegularPrice?: number;
  SubTotal: number | null;
  Discount: number;
  Quantity: number;
  Warnings: string[];
}

interface Placed {
  OrderId: number;
  Items: Item[];
  SubTotal: number;
  Shipping: number;
  OrderTotal: number;
}

const data = <T>(res: { body: unknown }): T => (res.body as { Data: T }).Data;
const errors = (res: { body: unknown }): string =>
  (res.body as { ErrorList?: string[]; errors?: string[] }).ErrorList?.join(
    ' | ',
  ) ?? JSON.stringify(res.body);

/** Checkout and orders of new-catalog variants, over HTTP on PostgreSQL. */
describe('Checkout with product variants', () => {
  let store: TestApp;
  let admin: string;
  let keys = 0;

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

  const manage = async <T = unknown>(
    method: 'post' | 'put' | 'patch',
    path: string,
    body: object,
  ): Promise<T> => {
    const res = await store
      .call(method, `${CATALOG}${path}`, { token: admin })
      .send(body);
    if (res.status >= 300) {
      throw new Error(`${path}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return (res.body as { data: T }).data;
  };

  const variantsOf = async (productId: number) => {
    const res = await store
      .call('get', `${CATALOG}/products/${productId}/variants`, {
        token: admin,
      })
      .expect(200);
    return (res.body as { data: { variantId: number }[] }).data;
  };

  const setPrice = (productId: number, variantId: number, price: object) =>
    manage('put', `/products/${productId}/variants/${variantId}/price`, price);

  const receive = (variantId: number, quantity: number) =>
    manage('post', '/inventory/adjustments', {
      items: [{ variantId, type: 'RECEIPT', quantity }],
    });

  const stockOf = async (variantId: number) => {
    const res = await store
      .call('get', `${CATALOG}/inventory/${variantId}`, { token: admin })
      .expect(200);
    const { onHandQty, reservedQty } = (
      res.body as { data: { onHandQty: number; reservedQty: number } }
    ).data;
    return [onHandQty, reservedQty];
  };

  const movementTypes = async () =>
    (await store.db.select().from(movements))
      .map((movement) => movement.type)
      .sort();

  /** A published one-variant product with this much stock. */
  const publish = async (name: string, price: string, stock: number) => {
    const { categoryId } = await manage<{ categoryId: number }>(
      'post',
      '/categories',
      { name: `${name} things` },
    );
    const { productId } = await manage<{ productId: number }>(
      'post',
      '/products',
      { name, categoryIds: [categoryId], variant: { sku: name.toUpperCase() } },
    );
    const [{ variantId }] = await variantsOf(productId);
    await setPrice(productId, variantId, { regularPrice: price });
    if (stock > 0) await receive(variantId, stock);
    await manage('patch', `/products/${productId}/status`, {
      status: 'ACTIVE',
    });
    return { productId, variantId };
  };

  /** A tee with a Red variant at 300, on sale for 250, five in stock. */
  const tee = async () => {
    const { categoryId } = await manage<{ categoryId: number }>(
      'post',
      '/categories',
      { name: 'Shirts' },
    );
    const colour = await manage<{
      attributeId: number;
      options: { optionId: number }[];
    }>('post', '/attributes', {
      key: 'colour',
      name: 'Colour',
      inputType: 'SELECT',
      scope: 'VARIANT_OPTION',
      options: [{ value: 'Red' }],
    });
    await manage(
      'put',
      `/categories/${categoryId}/attributes/${colour.attributeId}`,
      { isFilterable: true },
    );
    const { productId } = await manage<{ productId: number }>(
      'post',
      '/products',
      {
        name: 'Soft Tee',
        productType: 'VARIABLE',
        categoryIds: [categoryId],
      },
    );
    await manage('post', `/products/${productId}/variants/generate`, {
      axes: [colour.attributeId],
      variants: [{ optionIds: [colour.options[0].optionId], sku: 'TEE-RED' }],
    });
    const [{ variantId }] = await variantsOf(productId);
    await setPrice(productId, variantId, {
      regularPrice: '300',
      salePrice: '250',
    });
    await receive(variantId, 5);
    await manage('patch', `/products/${productId}/status`, {
      status: 'ACTIVE',
    });
    return { productId, variantId, categoryId };
  };

  const add = (token: string | undefined, variantId: number, quantity = 1) =>
    store
      .call('post', '/shoppingcart/items', { token })
      .send({ Data: { VariantId: variantId, Quantity: quantity } });

  const cart = async (token: string) =>
    data<{ Items: Item[]; SubTotal: number; IsCheckoutAllowed: boolean }>(
      await store.call('get', '/shoppingcart', { token }).expect(ok),
    );

  const confirm = (token: string, change: Record<string, unknown> = {}) =>
    store.confirm(token, `variant-order-${++keys}`, change);

  const order = async (token: string): Promise<Placed> =>
    data<Placed>(await confirm(token).expect(ok));

  const act = (orderId: number, action: string) =>
    store.call('post', `/admin/orders/${orderId}/${action}`, { token: admin });

  const ship = async (orderId: number) => {
    await act(orderId, 'confirm').expect(ok);
    await act(orderId, 'process').expect(ok);
    await act(orderId, 'ship').expect(ok);
  };

  it('places an order with a snapshot of the variant and holds its stock', async () => {
    const { variantId } = await tee();
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    expect(await stockOf(variantId)).toEqual([5, 0]);

    const placed = await order(token);

    expect(placed.Items).toEqual([
      expect.objectContaining({
        ProductId: 0,
        VariantId: variantId,
        ProductName: 'Soft Tee',
        VariantTitle: 'Red',
        Sku: 'TEE-RED',
        AttributeInfo: 'Colour: Red',
        SelectedAttributes: [{ Name: 'Colour', Value: 'Red' }],
        UnitPrice: 250,
        RegularPrice: 300,
        Quantity: 2,
        Discount: 0,
        SubTotal: 500,
      }),
    ]);
    expect([placed.SubTotal, placed.Shipping, placed.OrderTotal]).toEqual([
      500, 60, 560,
    ]);
    expect(await stockOf(variantId)).toEqual([5, 2]);
    expect(await store.db.select().from(reservations)).toEqual([
      expect.objectContaining({
        reference: `order:${placed.OrderId}`,
        orderId: placed.OrderId,
        status: 'CONFIRMED',
        expiresAt: null,
      }),
    ]);
    expect((await cart(token)).Items).toEqual([]);
  });

  it('orders old products and variants together', async () => {
    await store.insertProducts(eraser({ stockQuantity: 10 }));
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await store.addToCart(token, ERASER, 2).expect(ok);
    await add(token, variantId, 1).expect(ok);

    const placed = await order(token);

    expect(placed.Items.map((i) => [i.ProductId, i.VariantId])).toEqual([
      [ERASER, undefined],
      [0, variantId],
    ]);
    const [old] = await store.db
      .select()
      .from(products)
      .where(eq(products.productId, ERASER));
    expect(old.stockQuantity).toBe(8);
    expect(await stockOf(variantId)).toEqual([5, 1]);

    await act(placed.OrderId, 'cancel').expect(ok);
    const [restored] = await store.db
      .select()
      .from(products)
      .where(eq(products.productId, ERASER));
    expect(restored.stockQuantity).toBe(10);
    expect(await stockOf(variantId)).toEqual([5, 0]);
  });

  it('merges repeated adds, updates and removes a variant line', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    const again = await add(token, variantId, 2).expect(ok);
    expect(data(again)).toEqual({
      ProductId: 0,
      VariantId: variantId,
      Quantity: 4,
      TotalShoppingCartProducts: 4,
    });
    expect(errors(await add(token, variantId, 2).expect(400))).toContain(
      'Only 5 left in stock (4 already in your cart)',
    );
    const [line] = (await cart(token)).Items;
    const update = (quantity: number) =>
      store
        .call('put', `/shoppingcart/items/${line.Id}`, { token })
        .send({ Data: { Quantity: quantity } });
    await update(6).expect(400);
    await update(5).expect(ok);
    expect(await store.db.select().from(shoppingCartItems)).toHaveLength(1);
    await store
      .call('delete', `/shoppingcart/items/${line.Id}`, { token })
      .expect(ok);
    expect((await cart(token)).Items).toEqual([]);
  });

  it("moves a guest's variant line into the customer's cart on sign-in", async () => {
    const { variantId } = await publish('Pen', '20', 5);
    await add(undefined, variantId, 2).expect(ok);
    await store.customer(1, 'another-device-0001');

    const res = await store
      .login('customer1@example.com', 'secret123')
      .expect(ok);
    const token = data<{ Token: string }>(res).Token;

    expect((await cart(token)).Items).toEqual([
      expect.objectContaining({ VariantId: variantId, Quantity: 2 }),
    ]);
  });

  it('refuses a request that sends a price or mixes the two kinds of id', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    const send = (extra: object) =>
      store
        .call('post', '/shoppingcart/items', { token })
        .send({ Data: { VariantId: variantId, Quantity: 1, ...extra } });

    await send({ UnitPrice: 1 }).expect(400);
    await send({ ProductId: ERASER }).expect(400);
    await add(token, variantId).expect(ok);
    await confirm(token, { OrderTotal: 1 }).expect((res) =>
      expect(res.status).toBe(400),
    );
    expect(await store.db.select().from(orders)).toEqual([]);
    expect((await order(token)).OrderTotal).toBe(80);
  });

  it('asks to confirm again after a price change', async () => {
    const { productId, variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    await setPrice(productId, variantId, { regularPrice: '35' });

    const stale = await confirm(token, { ExpectedTotal: 80 });

    expect(stale.status).toBe(409);
    expect((await cart(token)).SubTotal).toBe(35);
    expect(await store.db.select().from(orders)).toEqual([]);
    expect(await stockOf(variantId)).toEqual([5, 0]);
    await confirm(token, { ExpectedTotal: 95 }).expect(ok);
  });

  it('keeps old orders unchanged when the product changes later', async () => {
    const { productId, variantId, categoryId } = await tee();
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    const placed = await order(token);

    await setPrice(productId, variantId, { regularPrice: '999' });
    await manage('put', `/products/${productId}`, {
      name: 'Renamed Tee',
      productType: 'VARIABLE',
      categoryIds: [categoryId],
    });
    await manage('put', `/products/${productId}/variants/${variantId}`, {
      sku: 'TEE-NEW',
    });

    const read = data<Placed>(
      await store.call('get', `/order/${placed.OrderId}`, { token }).expect(ok),
    );
    expect(read.Items).toEqual(placed.Items);
    expect(read.OrderTotal).toBe(placed.OrderTotal);
  });

  it('refuses an inactive variant, in the cart and at checkout', async () => {
    const { productId, variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    await manage('patch', `/products/${productId}/status`, {
      status: 'ARCHIVED',
    });

    const [line] = (await cart(token)).Items;
    expect(line.Warnings).toEqual(['This product is no longer available']);
    expect(line.UnitPrice).toBeNull();
    const refused = await confirm(token);
    expect(refused.status).toBe(400);
    expect(errors(refused)).toContain('no longer available');
    await add(token, variantId).expect(404);
    await add(token, 999_999).expect(404);
  });

  it('refuses more than is in stock, and allows a backorder', async () => {
    const { variantId } = await publish('Pen', '20', 2);
    const token = await store.customer(1);
    await add(token, variantId, 3).expect(400);

    await store
      .call('put', `${CATALOG}/inventory/${variantId}/settings`, {
        token: admin,
      })
      .send({ allowBackorder: true, backorderLimit: 1 })
      .expect(200);
    await add(token, variantId, 3).expect(ok);
    const placed = await order(token);
    expect(await stockOf(variantId)).toEqual([2, 3]);

    await act(placed.OrderId, 'confirm').expect(ok);
    await act(placed.OrderId, 'process').expect(ok);
    // The third unit has not arrived: nothing moves.
    await act(placed.OrderId, 'ship').expect(409);
    expect(await stockOf(variantId)).toEqual([2, 3]);
    await receive(variantId, 1);
    await act(placed.OrderId, 'ship').expect(ok);
    expect(await stockOf(variantId)).toEqual([0, 0]);
  });

  it('sells the last units to only as many buyers as there are units', async () => {
    const { variantId } = await publish('Pen', '20', 3);
    const tokens: string[] = [];
    for (let n = 1; n <= 8; n++) {
      const token = await store.customer(n);
      await add(token, variantId).expect(ok);
      tokens.push(token);
    }

    const results = await statuses(tokens.map((token) => confirm(token)));

    expect(results.filter((status) => status === 200)).toHaveLength(3);
    for (const status of results.filter((s) => s !== 200)) {
      expect([400, 409]).toContain(status);
    }
    expect(await stockOf(variantId)).toEqual([3, 3]);
    expect(await store.db.select().from(orders)).toHaveLength(3);
    expect(await store.db.select().from(reservations)).toHaveLength(3);
  });

  it('places one order and holds once for a double confirmation', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    const quote = await store.quote(token);
    const send = () =>
      store.confirm(token, 'double-tap-0001', { ShippingQuote: quote });

    const results = await Promise.all([send(), send(), send()]);
    const retried = await send();

    expect([...results, retried].map((r) => r.status)).toEqual([
      200, 200, 200, 200,
    ]);
    expect(
      new Set([...results, retried].map((r) => data<Placed>(r).OrderId)).size,
    ).toBe(1);
    expect(await stockOf(variantId)).toEqual([5, 2]);
    expect(await movementTypes()).toEqual(['RECEIPT', 'RESERVE']);
  });

  it('releases the stock once when the customer cancels', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    const { OrderId } = await order(token);
    const cancel = () =>
      store.call('post', `/order/${OrderId}/cancel`, { token });

    expect(await statuses([cancel(), cancel()])).toEqual([200, 409]);

    expect(await stockOf(variantId)).toEqual([5, 0]);
    expect(await movementTypes()).toEqual(['RECEIPT', 'RELEASE', 'RESERVE']);
    const [reservation] = await store.db.select().from(reservations);
    expect(reservation.status).toBe('RELEASED');
  });

  it('deducts the stock once when shipped, and puts it back once when returned', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    const { OrderId } = await order(token);
    await act(OrderId, 'confirm').expect(ok);
    await act(OrderId, 'process').expect(ok);

    expect(
      await statuses([act(OrderId, 'ship'), act(OrderId, 'ship')]),
    ).toEqual([200, 409]);
    expect(await stockOf(variantId)).toEqual([3, 0]);
    await act(OrderId, 'cancel').expect(409);

    expect(
      await statuses([act(OrderId, 'return'), act(OrderId, 'return')]),
    ).toEqual([200, 409]);
    expect(await stockOf(variantId)).toEqual([5, 0]);
    expect(await movementTypes()).toEqual([
      'FULFILL',
      'RECEIPT',
      'RESERVE',
      'RETURN',
    ]);
  });

  it('records payment once and moves no stock for it', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    const { OrderId } = await order(token);
    await ship(OrderId);
    await act(OrderId, 'deliver').expect(ok);

    await act(OrderId, 'markpaid').expect(409);

    expect(await stockOf(variantId)).toEqual([4, 0]);
  });

  it('follows admin edits of variant lines with the held stock', async () => {
    const pen = await publish('Pen', '20', 5);
    const pad = await publish('Pad', '50', 1);
    const token = await store.customer(1);
    await add(token, pen.variantId).expect(ok);
    const { OrderId } = await order(token);
    const edit = async (items: object[]) => {
      const [row] = await store.db
        .select()
        .from(orders)
        .where(eq(orders.orderId, OrderId));
      return store
        .call('put', `/admin/orders/${OrderId}/items`, { token: admin })
        .send({ updatedAt: row.updatedAt.toISOString(), items });
    };

    expect(
      (
        await edit([
          { variantId: pen.variantId, quantity: 3 },
          { variantId: pad.variantId, quantity: 1 },
        ])
      ).status,
    ).toBe(200);
    expect(await stockOf(pen.variantId)).toEqual([5, 3]);
    expect(await stockOf(pad.variantId)).toEqual([1, 1]);

    expect(
      (await edit([{ variantId: pen.variantId, quantity: 9 }])).status,
    ).toBe(409);
    expect(await stockOf(pen.variantId)).toEqual([5, 3]);
    expect(await stockOf(pad.variantId)).toEqual([1, 1]);

    expect(
      (await edit([{ variantId: pad.variantId, quantity: 1 }])).status,
    ).toBe(200);
    expect(await stockOf(pen.variantId)).toEqual([5, 0]);
    await act(OrderId, 'cancel').expect(ok);
    expect(await stockOf(pad.variantId)).toEqual([1, 0]);
  });

  it('adds the variant again on reorder, at the price of today', async () => {
    const { productId, variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId, 2).expect(ok);
    const { OrderId } = await order(token);
    await setPrice(productId, variantId, { regularPrice: '25' });

    await store.call('post', `/order/${OrderId}/reorder`, { token }).expect(ok);

    expect((await cart(token)).SubTotal).toBe(50);
  });

  it('frees an overdue checkout hold before judging the stock', async () => {
    const { variantId } = await publish('Pen', '20', 1);
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    await store.app.get(ReservationsService, { strict: false }).reserve({
      reference: 'abandoned-1',
      items: [{ variantId, quantity: 1 }],
      ttlSeconds: 0,
    });

    await order(token);

    expect(await stockOf(variantId)).toEqual([1, 1]);
  });

  it('does not let the reservation screen release an order hold', async () => {
    const { variantId } = await publish('Pen', '20', 5);
    const token = await store.customer(1);
    await add(token, variantId).expect(ok);
    await order(token);
    const [reservation] = await store.db.select().from(reservations);

    await store
      .call('post', `${CATALOG}/reservations/${reservation.code}/release`, {
        token: admin,
      })
      .expect(400);

    expect(await stockOf(variantId)).toEqual([5, 1]);
  });

  it('counts variant products apart in the best sellers report', async () => {
    const pen = await publish('Pen', '20', 5);
    const pad = await publish('Pad', '50', 5);
    const token = await store.customer(1);
    await add(token, pen.variantId, 2).expect(ok);
    await add(token, pad.variantId, 1).expect(ok);
    await order(token);

    const res = await store
      .call('get', '/admin/reports/bestsellers', { token: admin })
      .expect(200);

    expect((res.body as { data: { items: object[] } }).data.items).toEqual([
      expect.objectContaining({
        productId: 0,
        catalogProductId: pen.productId,
        quantity: 2,
      }),
      expect.objectContaining({
        productId: 0,
        catalogProductId: pad.productId,
        quantity: 1,
      }),
    ]);
  });
});
