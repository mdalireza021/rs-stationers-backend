import {
  type CalculationLine,
  CouponCalculationService,
  type CouponTerms,
  fromMinor,
} from './coupon-calculation.service.js';

const service = new CouponCalculationService();

const percentage = (value: string, cap: string | null = null): CouponTerms => ({
  discountType: 'PERCENTAGE',
  discountValue: value,
  maximumDiscountAmount: cap,
});
const fixed = (value: string): CouponTerms => ({
  discountType: 'FIXED_AMOUNT',
  discountValue: value,
  maximumDiscountAmount: null,
});
const freeShipping: CouponTerms = {
  discountType: 'FREE_SHIPPING',
  discountValue: '0.00',
  maximumDiscountAmount: null,
};
const line = (subtotal: bigint, eligible = true): CalculationLine => ({
  subtotal,
  eligible,
});
const sum = (amounts: bigint[]) => amounts.reduce((a, b) => a + b, 0n);

describe('CouponCalculationService', () => {
  it('takes a percentage of the eligible lines only', () => {
    const result = service.calculate(
      percentage('10'),
      [line(100_00n), line(50_00n, false), line(200_00n)],
      60_00n,
    );

    expect(result).toEqual({
      discount: 30_00n,
      shippingDiscount: 0n,
      allocations: [10_00n, 0n, 20_00n],
    });
  });

  it.each([
    // 12.5% of 0.20 is 2.5 poisha; halves round up.
    ['12.50', 20n, 3n],
    ['12.50', 19n, 2n],
    ['33.33', 100_00n, 33_33n],
    ['100', 99_99n, 99_99n],
  ])('rounds %s%% of %s poisha to %s', (value, subtotal, expected) => {
    expect(
      service.calculate(percentage(value), [line(subtotal)], 0n).discount,
    ).toBe(expected);
  });

  it('caps a percentage at the maximum discount', () => {
    const result = service.calculate(
      percentage('50', '75.00'),
      [line(500_00n)],
      0n,
    );

    expect(result.discount).toBe(75_00n);
  });

  it('never takes a fixed amount above the eligible subtotal', () => {
    const result = service.calculate(
      fixed('500.00'),
      [line(120_00n), line(900_00n, false)],
      60_00n,
    );

    expect(result.discount).toBe(120_00n);
    expect(result.allocations).toEqual([120_00n, 0n]);
  });

  it('hands out leftover poisha so the parts add up', () => {
    const thirds = service.calculate(
      fixed('10.00'),
      [line(100_00n), line(100_00n), line(100_00n)],
      0n,
    );
    expect(thirds.allocations).toEqual([3_34n, 3_33n, 3_33n]);

    const lines = Array.from({ length: 97 }, (_, i) => line(BigInt(i + 1)));
    const many = service.calculate(fixed('13.37'), lines, 0n);
    expect(sum(many.allocations)).toBe(many.discount);
    many.allocations.forEach((amount, i) => {
      expect(amount <= lines[i].subtotal && amount >= 0n).toBe(true);
    });
  });

  it('frees delivery without touching the items', () => {
    const result = service.calculate(freeShipping, [line(100_00n)], 80_00n);

    expect(result).toEqual({
      discount: 0n,
      shippingDiscount: 80_00n,
      allocations: [0n],
    });
  });

  it('gives nothing when no line is eligible', () => {
    for (const terms of [freeShipping, fixed('5'), percentage('10')]) {
      const result = service.calculate(terms, [line(100n, false)], 80_00n);
      expect(result.discount + result.shippingDiscount).toBe(0n);
    }
  });

  it('writes poisha as numeric text', () => {
    expect([0n, 5n, 1234_50n].map(fromMinor)).toEqual([
      '0.00',
      '0.05',
      '1234.50',
    ]);
  });
});
