import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import {
  CartStateRepository,
  CouponCodeAdded,
} from './cart-state.repository.js';
import { DiscountLimitation } from './discount-type.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';
import { DiscountRepository } from './discount.repository.js';
import {
  COUPON_NO_LONGER_EXISTS,
  DiscountService,
  DiscountUnavailableError,
} from './discount.service.js';

const now = new Date('2026-12-05T12:00:00Z');
const session = { id: 'session' } as unknown as Transaction;
const jane = { key: 'customer:5', customerId: 5, deviceId: 'device-1' };
const guest = { key: 'guest:device-1', customerId: null, deviceId: 'device-1' };
const errorsOf = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(BadRequestException);
  return (error as BadRequestException).getResponse();
};

describe('DiscountService', () => {
  let service: DiscountService;
  const discounts = {
    findCurrent: vi.fn(),
    findByCouponCodes: vi.fn(),
    findByIds: vi.fn(),
    takeUse: vi.fn(),
    giveBackUses: vi.fn(),
  };
  const usages = {
    countByCustomer: vi.fn(),
    create: vi.fn(),
    deleteByOrder: vi.fn(),
  };
  const cartStates = {
    couponCodes: vi.fn(),
    addCouponCode: vi.fn(),
    removeCouponCode: vi.fn(),
    clearCouponCodes: vi.fn(),
    deleteByOwner: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    discounts.findCurrent.mockResolvedValue([discountOf(), welcomeCoupon()]);
    discounts.findByCouponCodes.mockResolvedValue([]);
    discounts.takeUse.mockResolvedValue(true);
    usages.countByCustomer.mockResolvedValue(new Map());
    cartStates.couponCodes.mockResolvedValue([]);
    cartStates.addCouponCode.mockResolvedValue(CouponCodeAdded.Added);
    const moduleRef = await Test.createTestingModule({
      providers: [
        DiscountService,
        { provide: DiscountRepository, useValue: discounts },
        { provide: DiscountUsageRepository, useValue: usages },
        { provide: CartStateRepository, useValue: cartStates },
      ],
    }).compile();
    service = moduleRef.get(DiscountService);
  });

  describe('forShopper', () => {
    it('gives anyone the discounts without coupon codes', async () => {
      const { calculator, coupons } = await service.forShopper(
        { owner: guest, roles: [] },
        now,
      );
      expect(calculator.discounts.map((d) => d.discountId)).toEqual([1]);
      expect(coupons).toEqual([]);
      expect(usages.countByCustomer).not.toHaveBeenCalled();
    });

    it('adds the coupon codes the customer applied, counting their uses', async () => {
      cartStates.couponCodes.mockResolvedValue(['WELCOME100', 'OLD10']);
      const old = discountOf({
        discountId: 9,
        couponCode: 'OLD10',
        requiresCouponCode: true,
        active: false,
      });
      discounts.findByCouponCodes.mockResolvedValue([old]);

      const { calculator, coupons } = await service.forShopper(
        { owner: jane, roles: ['Registered'] },
        now,
      );
      expect(calculator.discounts.map((d) => d.discountId)).toEqual([1, 2]);
      expect(usages.countByCustomer).toHaveBeenCalledWith([2], 5);
      expect(discounts.findByCouponCodes).toHaveBeenCalledWith(['OLD10']);
      expect(coupons).toEqual([
        { couponCode: 'WELCOME100', discount: welcomeCoupon(), problem: null },
        {
          couponCode: 'OLD10',
          discount: old,
          problem: 'The discount is not active',
        },
      ]);
    });

    it('reports a code whose discount was deleted', async () => {
      cartStates.couponCodes.mockResolvedValue(['GONE']);
      const { coupons } = await service.forShopper(
        { owner: guest, roles: [] },
        now,
      );
      expect(coupons).toEqual([
        {
          couponCode: 'GONE',
          discount: null,
          problem: COUPON_NO_LONGER_EXISTS,
        },
      ]);
    });
  });

  describe('forOrderEdit', () => {
    it("gives the customer's unlimited discounts, without coupon codes", async () => {
      discounts.findCurrent.mockResolvedValue([
        discountOf(),
        discountOf({ discountId: 3, customerRoles: ['Registered'] }),
        discountOf({
          discountId: 4,
          discountLimitation: DiscountLimitation.NTimesOnly,
          limitationTimes: 10,
        }),
        welcomeCoupon({ discountLimitation: DiscountLimitation.Unlimited }),
      ]);

      const forJane = await service.forOrderEdit(
        { customerId: 5, roles: ['Registered'] },
        now,
      );
      const forGuest = await service.forOrderEdit(
        { customerId: null, roles: [] },
        now,
      );

      expect(forJane.discounts.map((d) => d.discountId)).toEqual([1, 3]);
      expect(forGuest.discounts.map((d) => d.discountId)).toEqual([1]);
      expect(cartStates.couponCodes).not.toHaveBeenCalled();
    });
  });

  describe('applyCoupon', () => {
    it('applies a code the customer can use, in upper case', async () => {
      discounts.findByCouponCodes.mockResolvedValue([welcomeCoupon()]);
      await service.applyCoupon(
        { owner: jane, roles: ['Registered'] },
        ' welcome100 ',
        now,
      );
      expect(discounts.findByCouponCodes).toHaveBeenCalledWith(['WELCOME100']);
      expect(cartStates.addCouponCode).toHaveBeenCalledWith(
        jane,
        'WELCOME100',
        5,
        now,
      );
    });

    it.each([
      ['inactive', { active: false }],
      ['not started', { startDate: new Date('2026-12-31T00:00:00Z') }],
      ['expired', { endDate: new Date('2026-01-01T00:00:00Z') }],
    ])(
      'answers a code that is %s as if it did not exist',
      async (_, change) => {
        discounts.findByCouponCodes.mockResolvedValue([
          { ...welcomeCoupon(), ...change },
        ]);
        expect(
          await errorsOf(
            service.applyCoupon({ owner: jane, roles: [] }, 'welcome100', now),
          ),
        ).toEqual({
          message: 'The coupon code cannot be used',
          errors: ['WELCOME100: The coupon code is not valid'],
        });
        expect(cartStates.addCouponCode).not.toHaveBeenCalled();
      },
    );

    it('refuses an unknown code, one the shopper cannot use, or one too many', async () => {
      expect(
        await errorsOf(
          service.applyCoupon({ owner: jane, roles: [] }, 'nope', now),
        ),
      ).toEqual({
        message: 'The coupon code cannot be used',
        errors: ['NOPE: The coupon code is not valid'],
      });

      discounts.findByCouponCodes.mockResolvedValue([welcomeCoupon()]);
      expect(
        await errorsOf(
          service.applyCoupon({ owner: guest, roles: [] }, 'WELCOME100', now),
        ),
      ).toEqual({
        message: 'The coupon code cannot be used',
        errors: ['WELCOME100: Sign in to use this discount'],
      });

      cartStates.addCouponCode.mockResolvedValue(CouponCodeAdded.Full);
      expect(
        await errorsOf(
          service.applyCoupon({ owner: jane, roles: [] }, 'WELCOME100', now),
        ),
      ).toEqual({
        message: 'The coupon code cannot be used',
        errors: ['You can apply at most 5 coupon codes'],
      });
    });
  });

  it('removes an applied code, or says it was not applied', async () => {
    cartStates.removeCouponCode.mockResolvedValueOnce(true);
    await service.removeCoupon(jane, 'welcome100', now);
    expect(cartStates.removeCouponCode).toHaveBeenCalledWith(
      jane,
      'WELCOME100',
      now,
    );

    cartStates.removeCouponCode.mockResolvedValueOnce(false);
    await expect(service.removeCoupon(jane, 'X', now)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("moves a guest's coupon codes to the customer", async () => {
    cartStates.couponCodes.mockResolvedValue(['A1', 'B2']);
    await service.mergeCoupons(guest, jane, now);
    expect(cartStates.addCouponCode.mock.calls).toEqual([
      [jane, 'A1', 5, now],
      [jane, 'B2', 5, now],
    ]);
    expect(cartStates.deleteByOwner).toHaveBeenCalledWith(guest);
  });

  describe('recordUses', () => {
    const order = {
      orderId: 7,
      customOrderNumber: 'RS-000007',
      customerId: 5,
    };
    const limited = discountOf({
      discountId: 3,
      discountLimitation: DiscountLimitation.NTimesOnly,
      limitationTimes: 10,
    });

    it('counts limited uses and writes the usage history', async () => {
      discounts.findByIds.mockResolvedValue([
        discountOf(),
        welcomeCoupon(),
        limited,
      ]);
      await service.recordUses(
        order,
        [
          { discountId: 1, amount: 48 },
          { discountId: 2, amount: 100 },
          { discountId: 3, amount: 10 },
        ],
        now,
        session,
      );
      expect(usages.countByCustomer).toHaveBeenCalledWith([2], 5, session);
      // Unlimited discounts need no count.
      expect(discounts.takeUse.mock.calls).toEqual([
        [2, session],
        [3, session],
      ]);
      expect(usages.create).toHaveBeenCalledWith(
        [1, 2, 3].map((discountId, i) => ({
          discountId,
          amount: [48, 100, 10][i],
          orderId: 7,
          customOrderNumber: 'RS-000007',
          customerId: 5,
          createdAt: now,
          // The unlimited discount 1 took no use.
          counted: discountId !== 1,
        })),
        session,
      );
    });

    it('refuses a discount that is gone, used up or already used by the customer', async () => {
      discounts.findByIds.mockResolvedValue([welcomeCoupon(), limited]);
      await expect(
        service.recordUses(order, [{ discountId: 1, amount: 5 }], now, session),
      ).rejects.toEqual(new DiscountUnavailableError(1));

      discounts.takeUse.mockResolvedValueOnce(false);
      await expect(
        service.recordUses(order, [{ discountId: 3, amount: 5 }], now, session),
      ).rejects.toEqual(new DiscountUnavailableError(3));

      usages.countByCustomer.mockResolvedValue(new Map([[2, 1]]));
      await expect(
        service.recordUses(order, [{ discountId: 2, amount: 5 }], now, session),
      ).rejects.toEqual(new DiscountUnavailableError(2));
      expect(usages.create).not.toHaveBeenCalled();
    });
  });

  it('gives back the uses a cancelled order took, and only those', async () => {
    usages.deleteByOrder.mockResolvedValue([
      { discountId: 1, orderId: 7, counted: false },
      { discountId: 2, orderId: 7, counted: true },
      { discountId: 3, orderId: 7, counted: true },
      // Saved before `counted`.
      { discountId: 4, orderId: 7 },
    ]);
    await service.giveBackUses(7, session);
    expect(usages.deleteByOrder).toHaveBeenCalledWith(7, session);
    expect(discounts.giveBackUses.mock.calls).toEqual([
      [[2, 3], session],
      [[4], session, { onlyIfLimited: true }],
    ]);
  });
});
