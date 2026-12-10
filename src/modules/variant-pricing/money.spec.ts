import { MONEY_PATTERN, toMinor } from './money.js';

describe('money', () => {
  it('reads amounts exactly', () => {
    expect(toMinor('0')).toBe(0n);
    expect(toMinor('0.1') + toMinor('0.2')).toBe(toMinor('0.30'));
    expect(toMinor('9999999999.99')).toBe(999999999999n);
  });

  it('refuses what numeric(12,2) cannot hold', () => {
    for (const bad of ['-1', '1.005', '01', '1e3', '', '10000000000', ' 1']) {
      expect(MONEY_PATTERN.test(bad)).toBe(false);
      expect(() => toMinor(bad)).toThrow(RangeError);
    }
  });
});
