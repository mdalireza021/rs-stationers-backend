import {
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type ClientSession, type Connection, mongo } from 'mongoose';
import { RetryLaterException } from '../common/exceptions/retry-later.exception.js';

/** MongoDB's `IllegalOperation`, e.g. a transaction on a standalone server. */
const ILLEGAL_OPERATION = 20;

export const TRANSACTIONS_UNAVAILABLE_MESSAGE =
  'The store cannot take orders right now';

/** What a request gets when its transaction kept conflicting with others. */
export const STORE_BUSY_MESSAGE = 'The store is busy right now';

/**
 * Runs a transaction gets at most, counting the first, when MongoDB asks
 * for a retry because it conflicted with another (a write conflict). Each
 * conflict lets one of the racing transactions through, so ten checkouts
 * of one product at once take up to about seven runs (within a second);
 * this leaves room for busier moments. The time budget is the real bound.
 */
export const MAX_TRANSACTION_ATTEMPTS = 20;

/**
 * No retry starts after this long, so a request ends well within a Vercel
 * function's time. MongoDB's own limit is 120 seconds.
 */
export const TRANSACTION_RETRY_BUDGET_MS = 10_000;

/** Thrown from inside a transaction to stop MongoDB running it again. */
class RetriesExhaustedError extends Error {
  constructor(readonly attempts: number) {
    super(`Gave up a transaction after ${attempts} conflicting attempts`);
  }
}

/** Whether MongoDB refused a transaction because it is not a replica set. */
export function isTransactionsUnsupported(error: unknown): boolean {
  if (!(error instanceof mongo.MongoServerError)) return false;
  if (
    error.code === ILLEGAL_OPERATION &&
    /replica set|mongos/i.test(error.message)
  ) {
    return true;
  }
  // With retryable writes on (the default), the driver reports the refusal
  // as "does not support retryable writes" and keeps it as `originalError`.
  const original: unknown = error.originalError;
  return isTransactionsUnsupported(original);
}

/**
 * Runs writes to several documents as one MongoDB transaction: they commit
 * together or not at all. Transactions need a replica set (Atlas always is
 * one); locally, run `mongod --replSet rs0` and `rs.initiate()` once.
 */
@Injectable()
export class TransactionRunner {
  private readonly logger = new Logger(TransactionRunner.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  /**
   * Runs `work` in a transaction and returns its result. Every write in it
   * must be passed `session`. `work` may run more than once (MongoDB retries
   * transient conflicts, with a short random wait), so it must not change
   * anything outside the transaction. A throw aborts the transaction and is
   * rethrown.
   *
   * Retries stop after `MAX_TRANSACTION_ATTEMPTS` runs, or once
   * `TRANSACTION_RETRY_BUDGET_MS` has passed. Retrying a commit whose
   * outcome is unknown (a network error) stays MongoDB's to bound.
   * @throws RetryLaterException (503, Retry-After) when it kept conflicting.
   * @throws ServiceUnavailableException when MongoDB cannot run transactions.
   */
  async run<T>(
    work: (session: ClientSession) => Promise<T>,
    clock: () => number = Date.now,
  ): Promise<T> {
    const started = clock();
    let attempts = 0;
    try {
      return await this.connection.transaction((session) => {
        if (
          attempts >= MAX_TRANSACTION_ATTEMPTS ||
          (attempts > 0 && clock() - started >= TRANSACTION_RETRY_BUDGET_MS)
        ) {
          throw new RetriesExhaustedError(attempts);
        }
        attempts++;
        return work(session);
      });
    } catch (error) {
      if (error instanceof RetriesExhaustedError) {
        this.logger.warn(error.message);
        throw new RetryLaterException(
          STORE_BUSY_MESSAGE,
          1,
          ['Please try again in a moment'],
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      if (isTransactionsUnsupported(error)) {
        this.logger.error(
          'MongoDB refused a transaction: run it as a replica set (`mongod --replSet rs0`, then `rs.initiate()`).',
        );
        throw new ServiceUnavailableException({
          message: TRANSACTIONS_UNAVAILABLE_MESSAGE,
          errors: ['Please try again later'],
        });
      }
      throw error;
    }
  }
}
