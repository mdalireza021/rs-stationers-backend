import { qualifiesForFreeShipping } from './shipping-rates.js';

describe('qualifiesForFreeShipping', () => {
  const free = { isFreeShipping: true };
  const paid = { isFreeShipping: false };

  it('ships free when every product does', () => {
    expect(qualifiesForFreeShipping([free, free], 100, null)).toBe(true);
    expect(qualifiesForFreeShipping([free, paid], 100, null)).toBe(false);
  });

  it('ships free from the free-shipping amount on', () => {
    expect(qualifiesForFreeShipping([paid], 1999.99, 2000)).toBe(false);
    expect(qualifiesForFreeShipping([paid], 2000, 2000)).toBe(true);
  });

  it('never ships an empty cart free', () => {
    expect(qualifiesForFreeShipping([], 0, 0)).toBe(false);
  });
});
