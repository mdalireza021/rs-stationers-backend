import { type CouponDraft, couponProblems } from './coupon-rules.js';

const draft = (change: Partial<CouponDraft> = {}): CouponDraft => ({
  code: 'EID25',
  name: 'Eid sale',
  description: null,
  discountType: 'PERCENTAGE',
  discountValue: '25',
  minimumOrderAmount: '0',
  maximumDiscountAmount: null,
  startsAt: null,
  expiresAt: null,
  totalUsageLimit: null,
  perCustomerUsageLimit: null,
  firstOrderOnly: false,
  applicabilityScope: 'ALL_PRODUCTS',
  productIds: [],
  categoryIds: [],
  customerEligibility: 'ALL_CUSTOMERS',
  customerIds: [],
  status: 'DRAFT',
  isPublic: false,
  ...change,
});

describe('couponProblems', () => {
  it('accepts a sound coupon', () => {
    expect(couponProblems(draft())).toEqual([]);
    expect(couponProblems(draft({ discountValue: '100' }))).toEqual([]);
  });

  it.each<[string, Partial<CouponDraft>, RegExp]>([
    ['0 percent', { discountValue: '0' }, /at most 100/],
    ['over 100 percent', { discountValue: '100.01' }, /at most 100/],
    [
      'a fixed amount of 0',
      { discountType: 'FIXED_AMOUNT', discountValue: '0' },
      /above 0/,
    ],
    ['free shipping with a value', { discountType: 'FREE_SHIPPING' }, /free/],
    [
      'a cap on a fixed amount',
      { discountType: 'FIXED_AMOUNT', maximumDiscountAmount: '5' },
      /only for percentage/,
    ],
    ['a cap of 0', { maximumDiscountAmount: '0' }, /above 0/],
    [
      'an end at the start',
      { startsAt: new Date(5), expiresAt: new Date(5) },
      /after startsAt/,
    ],
    [
      'more per customer than in all',
      { totalUsageLimit: 1, perCustomerUsageLimit: 2 },
      /cannot exceed/,
    ],
    [
      'specific products without any',
      { applicabilityScope: 'SPECIFIC_PRODUCTS' },
      /productIds needs/,
    ],
    ['categories outside their scope', { categoryIds: [1] }, /is only for/],
    ['customers when open to all', { customerIds: [1] }, /is only for/],
  ])('refuses %s', (_case, change, message) => {
    expect(couponProblems(draft(change))).toEqual([
      expect.stringMatching(message) as string,
    ]);
  });
});
