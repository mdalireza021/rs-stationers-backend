import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import {
  ANYONE,
  DISCOUNT_EXPIRED,
  DISCOUNT_NEEDS_COUPON,
  DISCOUNT_NEEDS_SIGN_IN,
  DISCOUNT_NOT_ACTIVE,
  DISCOUNT_NOT_FOR_ACCOUNT,
  DISCOUNT_NOT_STARTED,
  DISCOUNT_USED_UP,
  DiscountCalculator,
  type DiscountShopper,
  discountValue,
  discountedPrice,
  ineligibility,
  minimumSubTotalProblem,
  preferredDiscount,
  targetsProduct,
  totalsByDiscount,
} from './discount-engine.js';
import { DiscountLimitation, DiscountType } from './discount-type.js';

const now = new Date('2026-12-05T12:00:00Z');
const notebook = { productId: 1002, categoryIds: [2, 3], manufacturerIds: [2] };
const jane: DiscountShopper = {
  customerId: 5,
  roles: ['Registered'],
  couponCodes: ['WELCOME100'],
  customerUses: new Map(),
};

describe('discountValue', () => {
  it('takes a percentage, at most the maximum, or a fixed amount', () => {
    expect(discountValue(discountOf({ discountPercentage: 12.5 }), 160)).toBe(
      20,
    );
    expect(discountValue(discountOf({ maximumDiscountAmount: 15 }), 160)).toBe(
      15,
    );
    expect(
      discountValue(
        discountOf({ usePercentage: false, discountAmount: 40 }),
        160,
      ),
    ).toBe(40);
  });

  it('never takes more than the amount, or anything off nothing', () => {
    expect(
      discountValue(
        discountOf({ usePercentage: false, discountAmount: 500 }),
        160,
      ),
    ).toBe(160);
    expect(discountValue(discountOf(), 0)).toBe(0);
  });
});

describe('preferredDiscount', () => {
  const tenPercent = discountOf({ discountId: 1 });
  const twentyOff = discountOf({
    discountId: 2,
    usePercentage: false,
    discountAmount: 20,
  });

  it('picks the best single discount', () => {
    expect(preferredDiscount([tenPercent, twentyOff], 160)).toEqual({
      applied: [{ discount: twentyOff, amount: 20 }],
      amount: 20,
    });
    expect(preferredDiscount([], 160)).toEqual({ applied: [], amount: 0 });
  });

  it('adds up cumulative discounts when that is better, never past the amount', () => {
    const both = [
      { ...tenPercent, isCumulative: true },
      { ...twentyOff, isCumulative: true },
    ];
    expect(preferredDiscount(both, 160)).toEqual({
      applied: [
        { discount: both[0], amount: 16 },
        { discount: both[1], amount: 20 },
      ],
      amount: 36,
    });
    const fifteenOff = (discountId: number) =>
      discountOf({
        discountId,
        usePercentage: false,
        discountAmount: 15,
        isCumulative: true,
      });
    const pair = [fifteenOff(5), fifteenOff(6)];
    expect(preferredDiscount(pair, 25)).toEqual({
      applied: [
        { discount: pair[0], amount: 15 },
        { discount: pair[1], amount: 10 },
      ],
      amount: 25,
    });
    // A tie goes to the fewest discounts.
    expect(preferredDiscount(both, 20).applied).toHaveLength(1);
  });
});

describe('ineligibility', () => {
  it('lets anyone use a plain active discount', () => {
    expect(ineligibility(discountOf(), ANYONE, now)).toBeNull();
  });

  it('needs the discount active and within its dates', () => {
    expect(ineligibility(discountOf({ active: false }), ANYONE, now)).toBe(
      DISCOUNT_NOT_ACTIVE,
    );
    expect(
      ineligibility(
        discountOf({ startDate: new Date('2026-12-06T00:00:00Z') }),
        ANYONE,
        now,
      ),
    ).toBe(DISCOUNT_NOT_STARTED);
    expect(
      ineligibility(
        discountOf({ endDate: new Date('2026-12-05T11:59:59Z') }),
        ANYONE,
        now,
      ),
    ).toBe(DISCOUNT_EXPIRED);
  });

  it('needs its coupon code applied and one of its roles', () => {
    expect(ineligibility(welcomeCoupon(), ANYONE, now)).toBe(
      DISCOUNT_NEEDS_COUPON,
    );
    expect(ineligibility(welcomeCoupon(), jane, now)).toBeNull();
    const forAdmins = discountOf({ customerRoles: ['Administrators'] });
    expect(ineligibility(forAdmins, ANYONE, now)).toBe(DISCOUNT_NEEDS_SIGN_IN);
    expect(ineligibility(forAdmins, jane, now)).toBe(DISCOUNT_NOT_FOR_ACCOUNT);
  });

  it('counts the uses of limited discounts', () => {
    const twice = discountOf({
      discountLimitation: DiscountLimitation.NTimesOnly,
      limitationTimes: 2,
    });
    expect(ineligibility({ ...twice, usageCount: 1 }, ANYONE, now)).toBeNull();
    expect(ineligibility({ ...twice, usageCount: 2 }, ANYONE, now)).toBe(
      DISCOUNT_USED_UP,
    );

    expect(
      ineligibility(
        welcomeCoupon(),
        { ...ANYONE, couponCodes: ['WELCOME100'] },
        now,
      ),
    ).toBe(DISCOUNT_NEEDS_SIGN_IN);
    const used = { ...jane, customerUses: new Map([[2, 1]]) };
    expect(ineligibility(welcomeCoupon(), used, now)).toBe(
      'You have already used this discount',
    );
    expect(
      ineligibility(welcomeCoupon({ limitationTimes: 2 }), used, now),
    ).toBeNull();
  });
});

describe('targetsProduct', () => {
  it('matches products, categories or brands by type', () => {
    expect(targetsProduct(discountOf(), notebook)).toBe(true);
    expect(targetsProduct(discountOf({ categoryIds: [1] }), notebook)).toBe(
      false,
    );
    expect(
      targetsProduct(
        discountOf({
          discountType: DiscountType.AssignedToSkus,
          productIds: [1002],
        }),
        notebook,
      ),
    ).toBe(true);
    expect(
      targetsProduct(
        discountOf({
          discountType: DiscountType.AssignedToManufacturers,
          manufacturerIds: [1],
        }),
        notebook,
      ),
    ).toBe(false);
    expect(targetsProduct(welcomeCoupon(), notebook)).toBe(false);
  });
});

describe('DiscountCalculator', () => {
  const freeShipping = discountOf({
    discountId: 3,
    discountType: DiscountType.AssignedToShipping,
    discountPercentage: 100,
    categoryIds: [],
  });
  const fiftyOffTotal = discountOf({
    discountId: 4,
    discountType: DiscountType.AssignedToOrderTotal,
    usePercentage: false,
    discountAmount: 50,
    categoryIds: [],
    minimumSubTotal: 500,
  });
  const calculator = new DiscountCalculator([
    discountOf(),
    welcomeCoupon(),
    freeShipping,
    fiftyOffTotal,
  ]);

  it('reduces each level with its own discounts', () => {
    expect(calculator.forProduct(notebook, 160).amount).toBe(16);
    expect(
      calculator.forProduct({ ...notebook, categoryIds: [] }, 160).amount,
    ).toBe(0);
    expect(calculator.forShipping(60, 400).amount).toBe(60);
    expect(calculator.forOrderTotal(600, 500).amount).toBe(50);
  });

  it('applies a minimum subtotal requirement', () => {
    expect(calculator.forSubTotal(999.99).amount).toBe(0);
    expect(calculator.forSubTotal(1000).amount).toBe(100);
    expect(calculator.forOrderTotal(600, 499).amount).toBe(0);
    expect(minimumSubTotalProblem(welcomeCoupon(), 850)).toBe(
      'Add tk 150.00 more to your cart to use this discount',
    );
    expect(minimumSubTotalProblem(welcomeCoupon(), 1000)).toBeNull();
  });

  it('shows the discounted price with what it was as the old price', () => {
    expect(discountedPrice(calculator, notebook, 160, null)).toEqual({
      price: 144,
      oldPrice: 160,
    });
    expect(discountedPrice(calculator, notebook, 160, 200)).toEqual({
      price: 144,
      oldPrice: 200,
    });
    expect(
      discountedPrice(DiscountCalculator.NONE, notebook, 160, null),
    ).toEqual({ price: 160, oldPrice: null });
  });
});

describe('totalsByDiscount', () => {
  it('adds up each discount, in the order first applied', () => {
    const a = discountOf({ discountId: 1 });
    const b = welcomeCoupon();
    expect(
      totalsByDiscount([
        { discount: a, amount: 16 },
        { discount: b, amount: 100 },
        { discount: a, amount: 32.5 },
        { discount: b, amount: 0 },
      ]),
    ).toEqual([
      { discount: a, amount: 48.5 },
      { discount: b, amount: 100 },
    ]);
  });
});
