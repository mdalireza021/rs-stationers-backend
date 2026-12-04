import { Injectable } from '@nestjs/common';
import {
  randomBytes,
  scrypt,
  type ScryptOptions,
  timingSafeEqual,
} from 'node:crypto';

/** scrypt cost: one of OWASP's recommended minimums (N=2^14, r=8, p=5; 16 MiB). */
const PARAMS = { N: 16384, r: 8, p: 5 } as const;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
/** Headroom above 128 * N * r * p bytes, which scrypt needs. */
const MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/**
 * Hashes and verifies customer passwords with scrypt (Node's built-in
 * crypto). Hashes are self-describing, `scrypt$N$r$p$salt$hash` with base64
 * salt and hash, so the cost can be raised later without breaking old ones.
 */
@Injectable()
export class PasswordHasher {
  private dummyHash?: Promise<string>;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await deriveKey(password, salt, KEY_LENGTH, {
      ...PARAMS,
      maxmem: MAX_MEMORY,
    });
    return [
      'scrypt',
      PARAMS.N,
      PARAMS.r,
      PARAMS.p,
      salt.toString('base64'),
      key.toString('base64'),
    ].join('$');
  }

  /** Constant-time check; false for a wrong password or a malformed hash. */
  async verify(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

    const [N, r, p] = parts.slice(1, 4).map(Number);
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (![N, r, p].every(Number.isSafeInteger) || expected.length === 0) {
      return false;
    }

    try {
      const actual = await deriveKey(password, salt, expected.length, {
        N,
        r,
        p,
        maxmem: MAX_MEMORY,
      });
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  /**
   * Spends the same time as checking a real password, for unknown accounts,
   * so response times do not reveal which emails are registered.
   */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('dummy-password-for-timing');
    await this.verify(password, await this.dummyHash);
  }
}
