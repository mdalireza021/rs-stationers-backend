import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { type ClientSession, mongo } from 'mongoose';
import { discountOf } from '../../../test/fixtures/discount.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { DiscountLimitation } from './discount-type.js';
import {
  DuplicateCouponCodeError,
  DiscountRepository,
} from './discount.repository.js';
import { Discount } from './schemas/discount.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const sorted = <T>(value: T) => ({ sort: () => ({ lean: () => exec(value) }) });
const session = { id: 'session' } as unknown as ClientSession;

describe('DiscountRepository', () => {
  const model = {
    find: vi.fn(),
    create: vi.fn(),
    updateOne: vi.fn(),
    updateMany: vi.fn(),
  };
  const ids = { next: vi.fn() };
  let repository: DiscountRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        DiscountRepository,
        { provide: getModelToken(Discount.name), useValue: model },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    repository = moduleRef.get(DiscountRepository);
  });

  it('finds the active discounts whose dates include now', async () => {
    const now = new Date('2026-12-05T12:00:00Z');
    model.find.mockReturnValue(sorted([discountOf()]));

    await expect(repository.findCurrent(now)).resolves.toEqual([discountOf()]);
    expect(model.find).toHaveBeenCalledWith({
      active: true,
      $and: [
        { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
        { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
      ],
    });
  });

  it('takes a use only while a NTimesOnly discount has some left', async () => {
    model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));
    await expect(repository.takeUse(3, session)).resolves.toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      {
        discountId: 3,
        active: true,
        $expr: {
          $or: [
            { $ne: ['$discountLimitation', DiscountLimitation.NTimesOnly] },
            { $lt: ['$usageCount', '$limitationTimes'] },
          ],
        },
      },
      { $inc: { usageCount: 1 } },
      { session },
    );

    model.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
    await expect(repository.takeUse(3, session)).resolves.toBe(false);
  });

  it('gives back uses of limited discounts only, never below 0', async () => {
    model.updateMany.mockReturnValue(exec({ modifiedCount: 2 }));
    await repository.giveBackUses([2, 3], session);
    expect(model.updateMany).toHaveBeenLastCalledWith(
      { discountId: { $in: [2, 3] }, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } },
      { session },
    );

    await repository.giveBackUses([4], session, { onlyIfLimited: true });
    expect(model.updateMany).toHaveBeenLastCalledWith(
      {
        discountId: { $in: [4] },
        discountLimitation: { $ne: DiscountLimitation.Unlimited },
        usageCount: { $gt: 0 },
      },
      { $inc: { usageCount: -1 } },
      { session },
    );

    await repository.giveBackUses([], session);
    expect(model.updateMany).toHaveBeenCalledTimes(2);
  });

  it('turns a taken coupon code into DuplicateCouponCodeError', async () => {
    ids.next.mockResolvedValue(5);
    const duplicate = new mongo.MongoServerError({ message: 'E11000' });
    duplicate.code = 11000;
    duplicate.keyPattern = { couponCode: 1 };
    model.create.mockRejectedValue(duplicate);
    const { discountId, usageCount, ...input } = discountOf({
      couponCode: 'SAVE10',
      requiresCouponCode: true,
    });
    void discountId;
    void usageCount;

    await expect(repository.create(input)).rejects.toEqual(
      new DuplicateCouponCodeError('SAVE10'),
    );
  });
});
