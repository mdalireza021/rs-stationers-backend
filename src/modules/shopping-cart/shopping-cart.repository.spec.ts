import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { type ClientSession, mongo, Types } from 'mongoose';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartItem } from './schemas/shopping-cart-item.schema.js';
import {
  CartLineLimitError,
  GUEST_CART_TTL_MS,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const CART = ShoppingCartType.ShoppingCart;

const exec = <T>(value: T) => ({
  lean: () => ({ exec: () => Promise.resolve(value) }),
});
const execFailing = (error: Error) => ({
  lean: () => ({ exec: () => Promise.reject(error) }),
});
const duplicateKey = () =>
  new mongo.MongoServerError({ message: 'E11000 duplicate key', code: 11000 });

const guest: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const customer: CartOwner = {
  key: 'customer:7',
  customerId: 7,
  deviceId: 'device-1',
};
const line = {
  productId: 1001,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
};
const now = new Date('2026-12-04T12:00:00Z');
const guestExpiry = new Date(now.getTime() + GUEST_CART_TTL_MS);
const lineId = '6750a1b2c3d4e5f601234567';
const record = (id: string, quantity: number) => ({
  _id: new Types.ObjectId(id),
  owner: 'guest:device-1',
  shoppingCartType: 'ShoppingCart',
  productId: 1001,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity,
});
const result = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

describe('ShoppingCartRepository', () => {
  let repository: ShoppingCartRepository;
  const items = {
    findOneAndUpdate: vi.fn(),
    findOneAndDelete: vi.fn(),
    updateMany: vi.fn(),
    findOne: vi.fn(),
    find: vi.fn(),
    updateOne: vi.fn(),
    deleteOne: vi.fn(),
    deleteMany: vi.fn(),
    aggregate: vi.fn(),
    exists: vi.fn(),
    countDocuments: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    items.updateMany.mockReturnValue({ exec: () => Promise.resolve({}) });
    const moduleRef = await Test.createTestingModule({
      providers: [
        ShoppingCartRepository,
        { provide: getModelToken(ShoppingCartItem.name), useValue: items },
      ],
    }).compile();
    repository = moduleRef.get(ShoppingCartRepository);
  });

  describe('addQuantity', () => {
    it('upserts the line atomically, only while it stays within the maximum', async () => {
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 3 }));

      await expect(
        repository.addQuantity(guest, CART, line, 2, 10, now),
      ).resolves.toBe(3);

      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        {
          owner: 'guest:device-1',
          shoppingCartType: CART,
          productId: 1001,
          attributesKey: '1:11',
          quantity: { $lte: 8 },
        },
        {
          $inc: { quantity: 2 },
          $set: { expiresAt: new Date(now.getTime() + GUEST_CART_TTL_MS) },
          $setOnInsert: {
            customerId: null,
            deviceId: 'device-1',
            attributes: line.attributes,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
    });

    it("renews every line of the guest's cart, so it expires as a whole", async () => {
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 1 }));

      await repository.addQuantity(guest, CART, line, 1, 10, now);

      expect(items.updateMany).toHaveBeenCalledWith(
        { owner: 'guest:device-1', shoppingCartType: CART },
        { $set: { expiresAt: new Date(now.getTime() + GUEST_CART_TTL_MS) } },
      );
    });

    it('never expires a customer line', async () => {
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 1 }));

      await repository.addQuantity(customer, CART, line, 1, 10, now);

      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'customer:7',
          shoppingCartType: CART,
        }),
        expect.objectContaining({
          $set: { expiresAt: null },
          $setOnInsert: expect.objectContaining({ customerId: 7 }) as unknown,
        }),
        expect.anything(),
      );
      expect(items.updateMany).not.toHaveBeenCalled();
    });

    it('joins a transaction, where a collision is not retried', async () => {
      const session = { id: 'session-1' } as unknown as ClientSession;
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 2 }));

      await repository.addQuantity(guest, CART, line, 2, 10, now, session);
      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { upsert: true, returnDocument: 'after', session },
      );
      expect(items.updateMany).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { session },
      );

      items.findOneAndUpdate.mockClear();
      items.findOneAndUpdate.mockReturnValue(execFailing(duplicateKey()));
      await expect(
        repository.addQuantity(guest, CART, line, 2, 10, now, session),
      ).rejects.toBeInstanceOf(CartLineLimitError);
      expect(items.findOneAndUpdate).toHaveBeenCalledOnce();
    });

    it('retries once when a concurrent request created the line first', async () => {
      items.findOneAndUpdate
        .mockReturnValueOnce(execFailing(duplicateKey()))
        .mockReturnValueOnce(exec({ quantity: 4 }));

      await expect(
        repository.addQuantity(guest, CART, line, 2, 10, now),
      ).resolves.toBe(4);
      expect(items.findOneAndUpdate).toHaveBeenCalledTimes(2);
    });

    it('reports the maximum when the line is already too full', async () => {
      items.findOneAndUpdate.mockReturnValue(execFailing(duplicateKey()));

      const result = repository.addQuantity(guest, CART, line, 2, 10, now);
      await expect(result).rejects.toBeInstanceOf(CartLineLimitError);
      await expect(result).rejects.toMatchObject({ maxQuantity: 10 });
      expect(items.findOneAndUpdate).toHaveBeenCalledTimes(2);
      expect(items.updateMany).not.toHaveBeenCalled();
    });

    it('does not write a quantity above the maximum', async () => {
      await expect(
        repository.addQuantity(guest, CART, line, 11, 10, now),
      ).rejects.toBeInstanceOf(CartLineLimitError);
      expect(items.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('passes other errors on without retrying', async () => {
      const failure = new Error('connection lost');
      items.findOneAndUpdate.mockReturnValue(execFailing(failure));

      await expect(
        repository.addQuantity(guest, CART, line, 1, 10, now),
      ).rejects.toBe(failure);
      expect(items.findOneAndUpdate).toHaveBeenCalledOnce();
    });
  });

  it('reads the quantity of a line, 0 when there is none', async () => {
    items.findOne.mockReturnValue({
      select: () => exec({ quantity: 3 }),
    });
    await expect(repository.findLineQuantity(guest, CART, line)).resolves.toBe(
      3,
    );
    expect(items.findOne).toHaveBeenCalledWith({
      owner: 'guest:device-1',
      shoppingCartType: CART,
      productId: 1001,
      attributesKey: '1:11',
    });

    items.findOne.mockReturnValue({ select: () => exec(null) });
    await expect(repository.findLineQuantity(guest, CART, line)).resolves.toBe(
      0,
    );
  });

  it('counts the items in a cart, 0 when it is empty', async () => {
    items.aggregate.mockReturnValue({
      exec: () => Promise.resolve([{ total: 6 }]),
    });
    await expect(repository.countProducts(guest, CART)).resolves.toBe(6);
    expect(items.aggregate).toHaveBeenCalledWith([
      { $match: { owner: 'guest:device-1', shoppingCartType: CART } },
      { $group: { _id: null, total: { $sum: '$quantity' } } },
    ]);

    items.aggregate.mockReturnValue({ exec: () => Promise.resolve([]) });
    await expect(repository.countProducts(guest, CART)).resolves.toBe(0);
  });

  describe('mergeLine', () => {
    const session = { id: 'session-1' } as unknown as ClientSession;
    const filter = {
      owner: 'customer:7',
      shoppingCartType: CART,
      productId: 1001,
      attributesKey: '1:11',
    };
    const inCustomerCart = (quantity: number | null) =>
      items.findOne.mockReturnValue({
        select: () => exec(quantity === null ? null : { quantity }),
      });
    const savedQuantity = () =>
      (
        items.updateOne.mock.lastCall as [
          unknown,
          { $set: { quantity: number } },
        ]
      )[1].$set.quantity;

    beforeEach(() => {
      items.updateOne.mockReturnValue(result({ matchedCount: 1 }));
    });

    it('adds the quantity to the line, in the transaction', async () => {
      inCustomerCart(4);

      await expect(
        repository.mergeLine(customer, CART, line, 3, 10, now, session),
      ).resolves.toBe(7);
      expect(items.findOne).toHaveBeenCalledWith(filter, null, { session });
      expect(items.updateOne).toHaveBeenCalledWith(
        filter,
        {
          $set: { quantity: 7, expiresAt: null },
          $setOnInsert: {
            customerId: 7,
            deviceId: 'device-1',
            attributes: line.attributes,
          },
        },
        { upsert: true, session },
      );
      // A customer's list never expires.
      expect(items.updateMany).not.toHaveBeenCalled();
    });

    it('creates the line, within the maximum', async () => {
      inCustomerCart(null);

      await expect(
        repository.mergeLine(customer, CART, line, 15, 10, now, session),
      ).resolves.toBe(10);
      expect(savedQuantity()).toBe(10);
    });

    it('fills a line up to the maximum, and never lowers one above it', async () => {
      inCustomerCart(8);
      await expect(
        repository.mergeLine(customer, CART, line, 4, 10, now, session),
      ).resolves.toBe(10);

      inCustomerCart(12);
      await expect(
        repository.mergeLine(customer, CART, line, 4, 10, now, session),
      ).resolves.toBe(12);
      expect(savedQuantity()).toBe(12);
    });

    it("renews a guest's list in the transaction", async () => {
      inCustomerCart(null);

      await repository.mergeLine(guest, CART, line, 2, 10, now, session);
      expect(items.updateMany).toHaveBeenCalledWith(
        { owner: 'guest:device-1', shoppingCartType: CART },
        { $set: { expiresAt: guestExpiry } },
        { session },
      );
    });
  });

  it("takes a line out of the owner's list, or finds it gone", async () => {
    const session = { id: 'session-1' } as unknown as ClientSession;
    items.findOneAndDelete.mockReturnValueOnce(exec(record(lineId, 2)));

    await expect(
      repository.takeLine(guest, CART, lineId, session),
    ).resolves.toEqual({
      id: lineId,
      productId: 1001,
      attributes: [{ attributeId: 1, valueIds: [11] }],
      attributesKey: '1:11',
      quantity: 2,
    });
    expect(items.findOneAndDelete).toHaveBeenCalledWith(
      { _id: lineId, owner: 'guest:device-1', shoppingCartType: CART },
      { session },
    );

    items.findOneAndDelete.mockReturnValueOnce(exec(null));
    await expect(
      repository.takeLine(guest, CART, lineId, session),
    ).resolves.toBeNull();
  });

  it("lists the owner's lines of one product, oldest first", async () => {
    const sort = vi.fn().mockReturnValue(exec([record(lineId, 2)]));
    items.find.mockReturnValue({ sort });

    await expect(
      repository.findProductLines(guest, CART, 1001),
    ).resolves.toMatchObject([{ id: lineId, productId: 1001, quantity: 2 }]);
    expect(items.find).toHaveBeenCalledWith(
      { owner: 'guest:device-1', shoppingCartType: CART, productId: 1001 },
      null,
      undefined,
    );
    expect(sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
  });

  it("lists the owner's lines oldest first, with their ids as hex", async () => {
    const sort = vi.fn().mockReturnValue(exec([record(lineId, 2)]));
    items.find.mockReturnValue({ sort });

    await expect(repository.findByOwner(guest, CART)).resolves.toEqual([
      {
        id: lineId,
        productId: 1001,
        attributes: [{ attributeId: 1, valueIds: [11] }],
        attributesKey: '1:11',
        quantity: 2,
      },
    ]);
    expect(items.find).toHaveBeenCalledWith({
      owner: 'guest:device-1',
      shoppingCartType: CART,
    });
    expect(sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
  });

  it("finds a line only in the owner's cart", async () => {
    items.findOne.mockReturnValue(exec(record(lineId, 2)));
    await expect(
      repository.findLine(guest, CART, lineId),
    ).resolves.toMatchObject({
      id: lineId,
      quantity: 2,
    });
    expect(items.findOne).toHaveBeenCalledWith({
      _id: lineId,
      owner: 'guest:device-1',
      shoppingCartType: CART,
    });

    items.findOne.mockReturnValue(exec(null));
    await expect(
      repository.findLine(customer, CART, lineId),
    ).resolves.toBeNull();
  });

  describe('the wishlist', () => {
    const WISHLIST = ShoppingCartType.Wishlist;

    it('keeps its lines apart from the cart, renewing only the wishlist', async () => {
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 1 }));

      await repository.addQuantity(guest, WISHLIST, line, 1, 10, now);
      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'guest:device-1',
          shoppingCartType: 'Wishlist',
          productId: 1001,
          attributesKey: '1:11',
        }),
        expect.anything(),
        expect.anything(),
      );
      expect(items.updateMany).toHaveBeenCalledWith(
        { owner: 'guest:device-1', shoppingCartType: 'Wishlist' },
        { $set: { expiresAt: guestExpiry } },
      );
    });

    it('tells whether the list has a product, with any values', async () => {
      items.exists
        .mockReturnValueOnce(result({ _id: new Types.ObjectId(lineId) }))
        .mockReturnValueOnce(result(null));

      await expect(
        repository.hasProduct(customer, WISHLIST, 1001),
      ).resolves.toBe(true);
      expect(items.exists).toHaveBeenCalledWith({
        owner: 'customer:7',
        shoppingCartType: 'Wishlist',
        productId: 1001,
      });
      await expect(
        repository.hasProduct(customer, WISHLIST, 1002),
      ).resolves.toBe(false);
    });
  });

  describe('setQuantity', () => {
    it("sets the quantity of a line in the owner's cart and renews a guest cart", async () => {
      items.updateOne.mockReturnValue(result({ matchedCount: 1 }));

      await expect(
        repository.setQuantity(guest, CART, lineId, 4, now),
      ).resolves.toBe(true);
      expect(items.updateOne).toHaveBeenCalledWith(
        { _id: lineId, owner: 'guest:device-1', shoppingCartType: CART },
        { $set: { quantity: 4 } },
      );
      expect(items.updateMany).toHaveBeenCalledWith(
        { owner: 'guest:device-1', shoppingCartType: CART },
        { $set: { expiresAt: guestExpiry } },
      );
    });

    it("reports a line that is not in the owner's cart", async () => {
      items.updateOne.mockReturnValue(result({ matchedCount: 0 }));

      await expect(
        repository.setQuantity(guest, CART, lineId, 4, now),
      ).resolves.toBe(false);
      expect(items.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('setProductQuantity', () => {
    it('upserts the line without options and renews a guest cart', async () => {
      items.updateOne.mockReturnValue(result({}));

      await repository.setProductQuantity(guest, CART, 1003, 4, now);

      expect(items.updateOne).toHaveBeenCalledWith(
        {
          owner: 'guest:device-1',
          shoppingCartType: CART,
          productId: 1003,
          attributesKey: '',
        },
        {
          $set: { quantity: 4, expiresAt: guestExpiry },
          $setOnInsert: {
            customerId: null,
            deviceId: 'device-1',
            attributes: [],
          },
        },
        { upsert: true },
      );
      expect(items.updateMany).toHaveBeenCalledOnce();
    });

    it('removes the line without options', async () => {
      items.deleteOne.mockReturnValue(result({ deletedCount: 0 }));

      await repository.deleteProductLine(customer, CART, 1003, now);

      expect(items.deleteOne).toHaveBeenCalledWith({
        owner: 'customer:7',
        shoppingCartType: CART,
        productId: 1003,
        attributesKey: '',
      });
    });
  });

  describe('deleteLine', () => {
    it("removes a line from the owner's cart and renews a guest cart", async () => {
      items.deleteOne.mockReturnValue(result({ deletedCount: 1 }));

      await expect(
        repository.deleteLine(guest, CART, lineId, now),
      ).resolves.toBe(true);
      expect(items.deleteOne).toHaveBeenCalledWith({
        _id: lineId,
        owner: 'guest:device-1',
        shoppingCartType: CART,
      });
      expect(items.updateMany).toHaveBeenCalledOnce();
    });

    it("reports a line that is not in the owner's cart", async () => {
      items.deleteOne.mockReturnValue(result({ deletedCount: 0 }));

      await expect(
        repository.deleteLine(customer, CART, lineId, now),
      ).resolves.toBe(false);
      expect(items.updateMany).not.toHaveBeenCalled();
    });
  });

  it("empties the owner's cart and counts the lines removed", async () => {
    items.deleteMany.mockReturnValue(result({ deletedCount: 3 }));

    await expect(repository.deleteByOwner(customer, CART)).resolves.toBe(3);
    expect(items.deleteMany).toHaveBeenCalledWith({
      owner: 'customer:7',
      shoppingCartType: CART,
    });
  });

  describe('removeCheckedOutLines', () => {
    const lines = [
      { id: lineId, quantity: 2 },
      { id: '6750a1b2c3d4e5f601234568', quantity: 3 },
    ];
    const filter = {
      owner: 'customer:7',
      shoppingCartType: CART,
      $or: [
        { _id: lineId, quantity: 2 },
        { _id: '6750a1b2c3d4e5f601234568', quantity: 3 },
      ],
    };

    it('removes the lines while each is still in the cart with its quantity', async () => {
      items.countDocuments.mockReturnValue(result(2));
      items.deleteMany.mockReturnValue(result({ deletedCount: 2 }));

      await expect(
        repository.removeCheckedOutLines(customer, lines),
      ).resolves.toBe(true);
      expect(items.countDocuments).toHaveBeenCalledWith(filter, {
        session: undefined,
      });
      expect(items.deleteMany).toHaveBeenCalledWith(filter, {
        session: undefined,
      });
    });

    it('removes nothing when a line changed or is gone', async () => {
      items.countDocuments.mockReturnValue(result(1));

      await expect(
        repository.removeCheckedOutLines(customer, lines),
      ).resolves.toBe(false);
      expect(items.deleteMany).not.toHaveBeenCalled();
    });
  });
});
