import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { RetryLaterException } from '../common/exceptions/retry-later.exception.js';
import { DATABASE } from './database.constants.js';
import type { Database } from './database.module.js';

/** A Drizzle transaction handle: pass it to every write inside `run`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** What a request gets when its transaction kept conflicting with others. */
export const STORE_BUSY_MESSAGE = 'The store is busy right now';

/**
 * Runs a transaction gets at most, counting the first, when PostgreSQL asks
 * for a retry (serialization failure 40001 or deadlock 40P01).
 */
export const MAX_TRANSACTION_ATTEMPTS = 20;

/**
 * No retry starts after this long, so a request ends well within a Vercel
 * function's time.
 */
export const TRANSACTION_RETRY_BUDGET_MS = 10_000;

const SERIALIZATION_FAILURE = '40001';
const DEADLOCK_DETECTED = '40P01';

/** Whether PostgreSQL aborted the transaction in a way a rerun can fix. */
export function isRetryable(error: unknown): boolean {
  for (
    let e = error, depth = 0;
    e && typeof e === 'object' && depth < 3;
    depth++
  ) {
    const { code, cause } = e as { code?: unknown; cause?: unknown };
    if (code === SERIALIZATION_FAILURE || code === DEADLOCK_DETECTED)
      return true;
    e = cause;
  }
  return false;
}

/**
 * Runs writes to several rows as one PostgreSQL transaction: they commit
 * together or not at all.
 */
@Injectable()
export class TransactionRunner {
  private readonly logger = new Logger(TransactionRunner.name);

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Runs `work` in a transaction and returns its result. Every write in it
   * must go through `tx`. `work` may run more than once (conflicts are
   * retried after a short random wait), so it must not change anything
   * outside the transaction. A throw rolls back and is rethrown.
   * @throws RetryLaterException (503, Retry-After) when it kept conflicting.
   */
  async run<T>(
    work: (tx: Transaction) => Promise<T>,
    clock: () => number = Date.now,
    sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ): Promise<T> {
    const started = clock();
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.db.transaction((tx) => work(tx));
      } catch (error) {
        if (!isRetryable(error)) throw error;
        if (
          attempt >= MAX_TRANSACTION_ATTEMPTS ||
          clock() - started >= TRANSACTION_RETRY_BUDGET_MS
        ) {
          this.logger.warn(
            `Gave up a transaction after ${attempt} conflicting attempts`,
          );
          throw new RetryLaterException(
            STORE_BUSY_MESSAGE,
            1,
            ['Please try again in a moment'],
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        await sleep(Math.floor(Math.random() * 25 * attempt));
      }
    }
  }
}
