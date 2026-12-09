import { describe, expect, it, vi } from 'vitest';
import { RetryLaterException } from '../common/exceptions/retry-later.exception.js';
import type { Database } from './database.module.js';
import {
  isRetryable,
  MAX_TRANSACTION_ATTEMPTS,
  TRANSACTION_RETRY_BUDGET_MS,
  TransactionRunner,
} from './transaction-runner.js';

const conflict = (code: string) =>
  Object.assign(new Error('conflict'), { code });

/** A database whose `transaction` runs the callback with a marker handle. */
function fakeDb() {
  const tx = { marker: true };
  const db = {
    transaction: vi.fn((work: (t: unknown) => Promise<unknown>) => work(tx)),
  };
  return { db: db as unknown as Database, tx, transaction: db.transaction };
}
const noSleep = () => Promise.resolve();

describe('isRetryable', () => {
  it('accepts serialization failures and deadlocks, also wrapped', () => {
    expect(isRetryable(conflict('40001'))).toBe(true);
    expect(isRetryable(conflict('40P01'))).toBe(true);
    expect(isRetryable(new Error('x', { cause: conflict('40001') }))).toBe(
      true,
    );
  });
  it('rejects everything else', () => {
    expect(isRetryable(conflict('23505'))).toBe(false);
    expect(isRetryable(new Error('plain'))).toBe(false);
    expect(isRetryable(undefined)).toBe(false);
  });
});

describe('TransactionRunner', () => {
  it('returns the result and passes the transaction handle', async () => {
    const { db, tx } = fakeDb();
    const work = vi.fn().mockResolvedValue('done');
    await expect(new TransactionRunner(db).run(work)).resolves.toBe('done');
    expect(work).toHaveBeenCalledWith(tx);
  });

  it('reruns after a conflict', async () => {
    const { db } = fakeDb();
    const work = vi
      .fn()
      .mockRejectedValueOnce(conflict('40001'))
      .mockResolvedValue('ok');
    await expect(
      new TransactionRunner(db).run(work, Date.now, noSleep),
    ).resolves.toBe('ok');
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('rethrows other errors without retrying', async () => {
    const { db } = fakeDb();
    const work = vi.fn().mockRejectedValue(conflict('23505'));
    await expect(
      new TransactionRunner(db).run(work, Date.now, noSleep),
    ).rejects.toMatchObject({ code: '23505' });
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('answers 503 after too many attempts', async () => {
    const { db } = fakeDb();
    const work = vi.fn().mockRejectedValue(conflict('40001'));
    await expect(
      new TransactionRunner(db).run(work, Date.now, noSleep),
    ).rejects.toBeInstanceOf(RetryLaterException);
    expect(work).toHaveBeenCalledTimes(MAX_TRANSACTION_ATTEMPTS);
  });

  it('answers 503 once the time budget is spent', async () => {
    const { db } = fakeDb();
    const work = vi.fn().mockRejectedValue(conflict('40P01'));
    let now = 0;
    const clock = () => (now += TRANSACTION_RETRY_BUDGET_MS);
    await expect(
      new TransactionRunner(db).run(work, clock, noSleep),
    ).rejects.toBeInstanceOf(RetryLaterException);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
