import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mongo } from 'mongoose';
import { GUEST_CART_TTL_MS } from '../shopping-cart/shopping-cart.repository.js';
import {
  CartStateRepository,
  CouponCodeAdded,
} from './cart-state.repository.js';
import { CartState } from './schemas/cart-state.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });
const now = new Date('2026-12-05T12:00:00Z');
const jane = { key: 'customer:5', customerId: 5, deviceId: 'device-1' };
const guest = { key: 'guest:device-1', customerId: null, deviceId: 'device-1' };

const duplicateOwner = () => {
  const error = new mongo.MongoServerError({ message: 'E11000' });
  error.code = 11000;
  error.keyPattern = { ownerKey: 1 };
  return error;
};

describe('CartStateRepository', () => {
  const model = { findOne: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn() };
  let repository: CartStateRepository;
  const codes = (couponCodes: string[] | null) =>
    model.findOne.mockReturnValueOnce(
      lean(couponCodes === null ? null : { couponCodes }),
    );

  beforeEach(async () => {
    vi.resetAllMocks();
    model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));
    const moduleRef = await Test.createTestingModule({
      providers: [
        CartStateRepository,
        { provide: getModelToken(CartState.name), useValue: model },
      ],
    }).compile();
    repository = moduleRef.get(CartStateRepository);
  });

  it("adds a code to a guest's state, which expires with the cart", async () => {
    codes(null);
    await expect(
      repository.addCouponCode(guest, 'SAVE10', 5, now),
    ).resolves.toBe(CouponCodeAdded.Added);
    expect(model.updateOne).toHaveBeenCalledWith(
      { ownerKey: 'guest:device-1', 'couponCodes.4': { $exists: false } },
      {
        $addToSet: { couponCodes: 'SAVE10' },
        $set: {
          customerId: null,
          deviceId: 'device-1',
          expiresAt: new Date(now.getTime() + GUEST_CART_TTL_MS),
        },
      },
      { upsert: true },
    );
  });

  it('changes nothing for a code applied already or a full cart', async () => {
    codes(['SAVE10']);
    await expect(
      repository.addCouponCode(jane, 'SAVE10', 5, now),
    ).resolves.toBe(CouponCodeAdded.AlreadyApplied);
    codes(['A', 'B']);
    await expect(repository.addCouponCode(jane, 'C', 2, now)).resolves.toBe(
      CouponCodeAdded.Full,
    );
    expect(model.updateOne).not.toHaveBeenCalled();
  });

  it('retries once when a concurrent request created the state first', async () => {
    codes(null);
    codes(['OTHER']);
    model.updateOne
      .mockReturnValueOnce({ exec: () => Promise.reject(duplicateOwner()) })
      .mockReturnValueOnce(exec({ modifiedCount: 1 }));

    await expect(
      repository.addCouponCode(jane, 'SAVE10', 5, now),
    ).resolves.toBe(CouponCodeAdded.Added);
    expect(model.updateOne).toHaveBeenCalledTimes(2);
  });

  it('removes a code only if applied', async () => {
    await expect(
      repository.removeCouponCode(jane, 'SAVE10', now),
    ).resolves.toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      { ownerKey: 'customer:5', couponCodes: 'SAVE10' },
      { $pull: { couponCodes: 'SAVE10' }, $set: { expiresAt: null } },
    );
    model.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
    await expect(repository.removeCouponCode(jane, 'NOPE', now)).resolves.toBe(
      false,
    );
  });
});
