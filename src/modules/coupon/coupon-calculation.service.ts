import { Injectable } from '@nestjs/common';
import type { CouponDiscountType } from '../../database/schema/coupon.js';
import { toMinor } from '../variant-pricing/money.js';

/** A coupon's discount, as its row stores it. */
export interface CouponTerms {
  discountType: CouponDiscountType;
  discountValue: string;
  maximumDiscountAmount: string | null;
}

/** An order line, in whole poisha. */
export interface CalculationLine {
  subtotal: bigint;
  /** Whether the coupon applies to it. */
  eligible: boolean;
}

export interface CouponAmounts {
  /** Off the items. */
  discount: bigint;
  /** Off the delivery charge. */
  shippingDiscount: bigint;
  /** What each line gets of `discount`, in the order of the lines. */
  allocations: bigint[];
}

/** Whole poisha as `numeric(12,2)` text; not negative. */
export const fromMinor = (poisha: bigint): string =>
  `${poisha / 100n}.${String(poisha % 100n).padStart(2, '0')}`;

const least = (a: bigint, b: bigint): bigint => (a < b ? a : b);

/**
 * What a coupon takes off, in exact integer arithmetic. The store has no tax,
 * so item discounts come off the merchandise subtotal and delivery discounts
 * off the delivery charge; nothing here can go below zero.
 */
@Injectable()
export class CouponCalculationService {
  /**
   * @param shipping the delivery charge the order would pay without the
   *   coupon, or 0.
   */
  calculate(
    terms: CouponTerms,
    lines: readonly CalculationLine[],
    shipping: bigint,
  ): CouponAmounts {
    const eligible = lines.reduce(
      (sum, line) => (line.eligible ? sum + line.subtotal : sum),
      0n,
    );
    const allocations = lines.map(() => 0n);
    if (terms.discountType === 'FREE_SHIPPING') {
      const applies = lines.some((line) => line.eligible);
      return {
        discount: 0n,
        shippingDiscount: applies ? shipping : 0n,
        allocations,
      };
    }

    const discount = this.itemDiscount(terms, eligible);
    if (discount > 0n) this.allocate(discount, eligible, lines, allocations);
    return { discount, shippingDiscount: 0n, allocations };
  }

  private itemDiscount(terms: CouponTerms, eligible: bigint): bigint {
    const value = toMinor(terms.discountValue);
    if (terms.discountType === 'FIXED_AMOUNT') return least(value, eligible);
    // `value` is the percentage in hundredths; halves round up.
    const share = (eligible * value + 5_000n) / 10_000n;
    const cap = terms.maximumDiscountAmount;
    return least(cap === null ? share : least(share, toMinor(cap)), eligible);
  }

  /**
   * Spreads `discount` over the eligible lines in proportion to their
   * subtotals, the poisha left over going to the largest remainders (earlier
   * lines first), so the parts add up and no line goes below zero.
   */
  private allocate(
    discount: bigint,
    eligible: bigint,
    lines: readonly CalculationLine[],
    allocations: bigint[],
  ): void {
    const remainders: { index: number; remainder: bigint }[] = [];
    let left = discount;
    lines.forEach((line, index) => {
      if (!line.eligible) return;
      const exact = discount * line.subtotal;
      allocations[index] = exact / eligible;
      left -= allocations[index];
      remainders.push({ index, remainder: exact % eligible });
    });
    remainders.sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    for (const { index } of remainders.slice(0, Number(left))) {
      allocations[index] += 1n;
    }
  }
}
