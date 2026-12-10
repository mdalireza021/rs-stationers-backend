import { effectivePrice, type PriceInput } from './effective-price.js';

describe('effective price', () => {
  const start = new Date('2026-01-01T00:00:00Z');
  const end = new Date('2026-02-01T00:00:00Z');
  const price: PriceInput = {
    regularPrice: '100.00',
    salePrice: '80.00',
    saleStartAt: start,
    saleEndAt: end,
  };
  const at = (time: number, input = price) =>
    effectivePrice(input, { at: new Date(time) });

  it('is the sale price from the start up to, not at, the end', () => {
    expect(at(start.getTime() - 1).effectivePrice).toBe('100.00');
    expect(at(start.getTime())).toEqual({
      effectivePrice: '80.00',
      onSale: true,
    });
    expect(at(end.getTime() - 1).onSale).toBe(true);
    expect(at(end.getTime()).onSale).toBe(false);
  });

  it('treats a missing date as open', () => {
    expect(at(0, { ...price, saleStartAt: null }).onSale).toBe(true);
    expect(at(end.getTime(), { ...price, saleEndAt: null }).onSale).toBe(true);
  });

  it('is the regular price without a sale price', () => {
    const input = { ...price, salePrice: null };
    expect(at(start.getTime(), input)).toEqual({
      effectivePrice: '100.00',
      onSale: false,
    });
  });
});
