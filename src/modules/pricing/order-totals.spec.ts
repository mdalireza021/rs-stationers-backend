import { lineSubTotal, orderSubTotal } from './order-totals.js';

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
});
