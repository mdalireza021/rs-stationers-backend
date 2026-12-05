import { lineSubTotal, orderSubTotal, orderTotals } from './order-totals.js';

describe('order totals', () => {
  it('multiplies the unit price by the quantity, in whole poisha', () => {
    expect(lineSubTotal(1450, 2)).toBe(2900);
    // 0.1 * 3 is 0.30000000000000004 in floating point.
    expect(lineSubTotal(0.1, 3)).toBe(0.3);
    expect(lineSubTotal(19.99, 3)).toBe(59.97);
  });

  it('adds up the line subtotals, ignoring lines that cannot be priced', () => {
    expect(orderSubTotal([2900, 240, null, 0.1, 0.2])).toBe(3140.3);
  });

  it('is 0 for an empty cart', () => {
    expect(orderSubTotal([])).toBe(0);
  });

  it('adds shipping and the payment fee, takes off the discounts', () => {
    expect(
      orderTotals({
        subTotal: 3260,
        subTotalDiscount: 200,
        shipping: 60,
        paymentFee: 20,
        discount: 100.5,
      }),
    ).toEqual({
      subTotal: 3260,
      subTotalDiscount: 200,
      shipping: 60,
      paymentFee: 20,
      discount: 100.5,
      total: 3039.5,
    });
    expect(
      orderTotals({
        subTotal: 0.1,
        subTotalDiscount: 0,
        shipping: 0.2,
        paymentFee: 0,
        discount: 0,
      }).total,
    ).toBe(0.3);
  });

  it('never totals below 0', () => {
    expect(
      orderTotals({
        subTotal: 50,
        subTotalDiscount: 0,
        shipping: 0,
        paymentFee: 0,
        discount: 80,
      }).total,
    ).toBe(0);
  });
});
