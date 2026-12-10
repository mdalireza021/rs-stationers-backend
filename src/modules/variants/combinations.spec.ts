import { cartesian, combinationKey, suggestSku } from './combinations.js';

describe('variant combinations', () => {
  it('combines every colour with every size', () => {
    const rows = cartesian([
      ['Black', 'White', 'Navy'],
      ['M', 'L', 'XL'],
    ]);
    expect(rows).toHaveLength(9);
    expect(rows[0]).toEqual(['Black', 'M']);
    expect(rows[8]).toEqual(['Navy', 'XL']);
  });

  it('keys a combination the same in any order', () => {
    const colour = { attributeId: 'a', optionId: '1' };
    const size = { attributeId: 'b', optionId: '2' };
    expect(combinationKey([size, colour])).toBe('a:1,b:2');
    expect(combinationKey([colour, size])).toBe('a:1,b:2');
    expect(combinationKey([])).toBe('');
  });

  it('suggests an SKU, falling back to the option code', () => {
    expect(
      suggestSku('t-shirt', [
        { value: 'Navy Blue', code: 1 },
        { value: 'নীল', code: 12 },
      ]),
    ).toBe('T-SHIRT-NAVY-BLUE-12');
    expect(suggestSku('x'.repeat(200), [])).toHaveLength(100);
  });
});
