import { PasswordHasher } from './password-hasher.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('correct horse');

    expect(hash).toMatch(/^scrypt\$16384\$8\$5\$[^$]+\$[^$]+$/);
    await expect(hasher.verify('correct horse', hash)).resolves.toBe(true);
    await expect(hasher.verify('correct hors', hash)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hasher.hash('same')).not.toBe(await hasher.hash('same'));
  });

  it.each([
    ['empty', ''],
    ['another algorithm', 'bcrypt$10$abc'],
    ['missing parts', 'scrypt$16384$8$5$salt'],
    ['bad parameters', 'scrypt$x$8$5$c2FsdA==$aGFzaA=='],
    ['an empty hash', 'scrypt$16384$8$5$c2FsdA==$'],
  ])('returns false for a malformed hash (%s)', async (_case, stored) => {
    await expect(hasher.verify('anything', stored)).resolves.toBe(false);
  });

  it('returns false for a tampered hash', async () => {
    const hash = await hasher.hash('secret');
    const parts = hash.split('$');
    parts[5] = Buffer.alloc(64, 1).toString('base64');

    await expect(hasher.verify('secret', parts.join('$'))).resolves.toBe(false);
  });

  it('runs a dummy check for unknown accounts', async () => {
    const verify = vi.spyOn(hasher, 'verify');
    await hasher.verifyDummy('guess');

    expect(verify).toHaveBeenCalledWith(
      'guess',
      expect.stringMatching(/^scrypt\$/),
    );
  });
});
