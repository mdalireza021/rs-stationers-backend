import {
  formatPrice,
  formatPriceAdjustment,
  priceBlock,
  roundMoney,
} from './price.formatter.js';

describe('price formatting', () => {
  it('formats taka with thousands separators and 2 decimals', () => {
    expect(formatPrice(1450)).toBe('tk 1,450.00');
    expect(formatPrice(1234567.5)).toBe('tk 1,234,567.50');
    expect(formatPrice(0)).toBe('tk 0.00');
    expect(formatPrice(-50)).toBe('-tk 50.00');
  });

  it('formats a price adjustment with its sign, or null when there is none', () => {
    expect(formatPriceAdjustment(100)).toBe('+tk 100.00');
    expect(formatPriceAdjustment(-50)).toBe('-tk 50.00');
    expect(formatPriceAdjustment(0)).toBeNull();
  });

  it('rounds to 2 decimals', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
  });

  describe('priceBlock', () => {
    it('computes the discount percentage (rounded down) and the amount saved', () => {
      expect(priceBlock(1450, 1800)).toEqual({
        Price: 1450,
        FormattedPrice: 'tk 1,450.00',
        OldPrice: 1800,
        FormattedOldPrice: 'tk 1,800.00',
        Discount: 19,
        DiscountValue: 350,
        FormattedDiscountValue: 'tk 350.00',
      });
    });

    it('does not lose a whole percent to float error', () => {
      expect(priceBlock(71, 100).Discount).toBe(29);
    });

    it('shows no old price and no discount when there is no higher old price', () => {
      const none = {
        OldPrice: null,
        FormattedOldPrice: null,
        Discount: 0,
        DiscountValue: 0,
        FormattedDiscountValue: null,
      };
      expect(priceBlock(120, null)).toMatchObject({ Price: 120, ...none });
      expect(priceBlock(120, 120)).toMatchObject(none);
      expect(priceBlock(120, 100)).toMatchObject(none);
    });
  });
});
