import { escapeRegex } from './regex.util.js';

describe('escapeRegex', () => {
  it('matches the text literally', () => {
    const pattern = new RegExp(escapeRegex('A5 (ruled) * 2.0?'));
    expect(pattern.test('Notebook A5 (ruled) * 2.0? pack')).toBe(true);
    expect(pattern.test('A5 ruled 2x0')).toBe(false);
  });
});
