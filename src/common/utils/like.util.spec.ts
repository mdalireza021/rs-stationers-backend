import { describe, expect, it } from 'vitest';
import { containsPattern, escapeLike, prefixPattern } from './like.util.js';

describe('like.util', () => {
  it('escapes wildcard characters', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
  it('builds contains and prefix patterns', () => {
    expect(containsPattern('a_b')).toBe('%a\\_b%');
    expect(prefixPattern('a%')).toBe('a\\%%');
  });
});
