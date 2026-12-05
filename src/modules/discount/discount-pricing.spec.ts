import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import { DiscountCalculator } from './discount-engine.js';
import {
  discountLine,
  discountedRate,
  discountedTotals,
} from './discount-pricing.js';
import { DiscountType } from './discount-type.js';

const notebook = { productId: 1002, categoryIds: [3], manufacturerIds: [] };

describe('discount pricing', () => {
  const halfShipping = discountOf({
    discountId: 3,
    discountType: DiscountType.AssignedToShipping,
    discountPercentage: 50,
    categoryIds: [],
  });
  const fivePercentTotal = discountOf({
    discountId: 4,
    discountType: DiscountType.AssignedToOrderTotal,
    discountPercentage: 5,
    categoryIds: [],
  });
  const calculator = new DiscountCalculator([
    discountOf(),
    welcomeCoupon(),
    halfShipping,
    fivePercentTotal,
  ]);

  it('takes the product discount off each unit of a line', () => {
    const line = discountLine(calculator, notebook, 160, 3);
    expect(line).toEqual({
      unitPrice: 144,
      subTotal: 432,
      discount: 48,
      applied: [{ discount: discountOf(), amount: 48 }],
    });
    expect(discountLine(DiscountCalculator.NONE, notebook, 160, 3)).toEqual({
      unitPrice: 160,
      subTotal: 480,
      discount: 0,
      applied: [],
    });
  });

  it('discounts the subtotal, then shipping, then the total', () => {
    const { totals, applied } = discountedTotals(calculator, {
      subTotal: 1200,
      shippingRate: 60,
      paymentFee: 20,
    });
    // 1200 − 100 + 30 + 20 = 1150; 5% of it is 57.50.
    expect(totals).toEqual({
      subTotal: 1200,
      subTotalDiscount: 100,
      shipping: 30,
      paymentFee: 20,
      discount: 57.5,
      total: 1092.5,
    });
    expect(applied.map((a) => [a.discount.discountId, a.amount])).toEqual([
      [2, 100],
      [3, 30],
      [4, 57.5],
    ]);
    expect(discountedRate(calculator, 60, 1200)).toBe(30);
  });
});
