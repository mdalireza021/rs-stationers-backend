import { STORE_CURRENCY } from '../../shared/constants/store.constants.js';

/**
 * Rounds an amount to whole poisha (2 decimals), halves away from zero:
 * 8.155 → 8.16, -1.005 → -1.01. `amount * 100` is read to 15 significant
 * digits first, the precision a double holds, so binary noise such as
 * 8.155 * 100 = 815.4999999999999 does not round the wrong way.
 */
export function roundMoney(amount: number): number {
  const poisha = Math.round(Number((Math.abs(amount) * 100).toPrecision(15)));
  // `+ 0` turns -0 into 0.
  return (Math.sign(amount) * poisha) / 100 + 0;
}

const AMOUNT_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `1450` → `tk 1,450.00`. */
export function formatPrice(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}${STORE_CURRENCY.Symbol} ${AMOUNT_FORMAT.format(Math.abs(amount))}`;
}

/** `100` → `+tk 100.00`, `-50` → `-tk 50.00`, `0` → null. */
export function formatPriceAdjustment(adjustment: number): string | null {
  if (adjustment === 0) return null;
  return `${adjustment > 0 ? '+' : '-'}${formatPrice(Math.abs(adjustment))}`;
}

/** The price fields shown together on the product page. */
export interface PriceBlock {
  Price: number;
  FormattedPrice: string;
  /** Null unless it is higher than `Price`. */
  OldPrice: number | null;
  FormattedOldPrice: string | null;
  /** Whole percent off the old price, rounded down; 0 without a discount. */
  Discount: number;
  /** Amount saved: `OldPrice - Price`; 0 without a discount. */
  DiscountValue: number;
  FormattedDiscountValue: string | null;
}

/**
 * The price, the old price and the discount between them. An old price that
 * is not higher than the price is not shown, so there is no discount.
 */
export function priceBlock(price: number, oldPrice: number | null): PriceBlock {
  const current = roundMoney(price);
  const previous = oldPrice === null ? null : roundMoney(oldPrice);

  if (previous === null || previous <= current) {
    return {
      Price: current,
      FormattedPrice: formatPrice(current),
      OldPrice: null,
      FormattedOldPrice: null,
      Discount: 0,
      DiscountValue: 0,
      FormattedDiscountValue: null,
    };
  }

  const saved = roundMoney(previous - current);
  return {
    Price: current,
    FormattedPrice: formatPrice(current),
    OldPrice: previous,
    FormattedOldPrice: formatPrice(previous),
    // The epsilon keeps float error (e.g. 28.999…) from losing a whole percent.
    Discount: Math.floor((saved * 100) / previous + 1e-9),
    DiscountValue: saved,
    FormattedDiscountValue: formatPrice(saved),
  };
}
