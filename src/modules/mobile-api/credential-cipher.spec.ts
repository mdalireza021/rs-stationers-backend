import { randomBytes } from 'node:crypto';
import { open, seal } from './credential-cipher.js';

describe('credential cipher', () => {
  const key = randomBytes(32);

  it('opens what it sealed, which does not show the text', () => {
    const sealed = seal('top secret', key, 'test');

    expect(JSON.stringify(sealed)).not.toContain('top secret');
    expect(open(sealed, key, 'test')).toBe('top secret');
  });

  it('seals the same text differently each time', () => {
    expect(seal('text', key, 'test')).not.toEqual(seal('text', key, 'test'));
  });

  it('refuses another key, another purpose and a changed value', () => {
    const sealed = seal('top secret', key, 'test');
    const changed = Buffer.from(sealed.ciphertext, 'base64');
    changed[0] ^= 1;

    expect(() => open(sealed, randomBytes(32), 'test')).toThrow();
    expect(() => open(sealed, key, 'other')).toThrow();
    expect(() =>
      open({ ...sealed, ciphertext: changed.toString('base64') }, key, 'test'),
    ).toThrow();
  });
});
