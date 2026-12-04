import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mongo } from 'mongoose';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartItem } from './schemas/shopping-cart-item.schema.js';
import {
  CartLineLimitError,
  GUEST_CART_TTL_MS,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';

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

describe('ShoppingCartRepository', () => {
  let repository: ShoppingCartRepository;
  const items = {
    findOneAndUpdate: vi.fn(),
    updateMany: vi.fn(),
    findOne: vi.fn(),
    aggregate: vi.fn(),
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
        repository.addQuantity(guest, line, 2, 10, now),
      ).resolves.toBe(3);

      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        {
          owner: 'guest:device-1',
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

      await repository.addQuantity(guest, line, 1, 10, now);

      expect(items.updateMany).toHaveBeenCalledWith(
        { owner: 'guest:device-1' },
        { $set: { expiresAt: new Date(now.getTime() + GUEST_CART_TTL_MS) } },
      );
    });

    it('never expires a customer line', async () => {
      items.findOneAndUpdate.mockReturnValue(exec({ quantity: 1 }));

      await repository.addQuantity(customer, line, 1, 10, now);

      expect(items.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ owner: 'customer:7' }),
        expect.objectContaining({
          $set: { expiresAt: null },
          $setOnInsert: expect.objectContaining({ customerId: 7 }) as unknown,
        }),
        expect.anything(),
      );
      expect(items.updateMany).not.toHaveBeenCalled();
    });

    it('retries once when a concurrent request created the line first', async () => {
      items.findOneAndUpdate
        .mockReturnValueOnce(execFailing(duplicateKey()))
        .mockReturnValueOnce(exec({ quantity: 4 }));

      await expect(
        repository.addQuantity(guest, line, 2, 10, now),
      ).resolves.toBe(4);
      expect(items.findOneAndUpdate).toHaveBeenCalledTimes(2);
    });

    it('reports the maximum when the line is already too full', async () => {
      items.findOneAndUpdate.mockReturnValue(execFailing(duplicateKey()));

      const result = repository.addQuantity(guest, line, 2, 10, now);
      await expect(result).rejects.toBeInstanceOf(CartLineLimitError);
      await expect(result).rejects.toMatchObject({ maxQuantity: 10 });
      expect(items.findOneAndUpdate).toHaveBeenCalledTimes(2);
      expect(items.updateMany).not.toHaveBeenCalled();
    });

    it('does not write a quantity above the maximum', async () => {
      await expect(
        repository.addQuantity(guest, line, 11, 10, now),
      ).rejects.toBeInstanceOf(CartLineLimitError);
      expect(items.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('passes other errors on without retrying', async () => {
      const failure = new Error('connection lost');
      items.findOneAndUpdate.mockReturnValue(execFailing(failure));

      await expect(
        repository.addQuantity(guest, line, 1, 10, now),
      ).rejects.toBe(failure);
      expect(items.findOneAndUpdate).toHaveBeenCalledOnce();
    });
  });

  it('reads the quantity of a line, 0 when there is none', async () => {
    items.findOne.mockReturnValue({
      select: () => exec({ quantity: 3 }),
    });
    await expect(repository.findLineQuantity(guest, line)).resolves.toBe(3);
    expect(items.findOne).toHaveBeenCalledWith({
      owner: 'guest:device-1',
      productId: 1001,
      attributesKey: '1:11',
    });

    items.findOne.mockReturnValue({ select: () => exec(null) });
    await expect(repository.findLineQuantity(guest, line)).resolves.toBe(0);
  });

  it('counts the items in a cart, 0 when it is empty', async () => {
    items.aggregate.mockReturnValue({
      exec: () => Promise.resolve([{ total: 6 }]),
    });
    await expect(repository.countProducts(guest)).resolves.toBe(6);
    expect(items.aggregate).toHaveBeenCalledWith([
      { $match: { owner: 'guest:device-1' } },
      { $group: { _id: null, total: { $sum: '$quantity' } } },
    ]);

    items.aggregate.mockReturnValue({ exec: () => Promise.resolve([]) });
    await expect(repository.countProducts(guest)).resolves.toBe(0);
  });
});
