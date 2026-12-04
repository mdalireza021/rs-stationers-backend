import {
  amountToFreeShipping,
  qualifiesForFreeShipping,
  rateFor,
} from './shipping-rates.js';

const rates = [
  { districtId: null, cityId: null, rate: 120 },
  { districtId: 14, cityId: null, rate: 60 },
  { districtId: 14, cityId: 6, rate: 40.005 },
];

describe('rateFor', () => {
  it("prefers the city's rate, then the district's, then the default", () => {
    expect(rateFor(rates, 14, 6)).toBe(40.01);
    expect(rateFor(rates, 14, 4)).toBe(60);
    expect(rateFor(rates, 14, null)).toBe(60);
    expect(rateFor(rates, 10, null)).toBe(120);
  });

  it('is null when no rate applies: the method does not deliver there', () => {
    expect(rateFor(rates.slice(1), 10, 3)).toBeNull();
    expect(rateFor([], 14, 6)).toBeNull();
  });

  it("never uses another city's rate for the district", () => {
    expect(
      rateFor([{ districtId: 14, cityId: 6, rate: 40 }], 14, 4),
    ).toBeNull();
  });
});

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

describe('amountToFreeShipping', () => {
  it('is what the subtotal lacks, or null when not applicable', () => {
    expect(amountToFreeShipping(false, 1450.5, 2000)).toBe(549.5);
    expect(amountToFreeShipping(true, 100, 2000)).toBeNull();
    expect(amountToFreeShipping(false, 100, null)).toBeNull();
  });
});
