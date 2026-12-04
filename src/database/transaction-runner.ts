import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type ClientSession, type Connection, mongo } from 'mongoose';

/** MongoDB's `IllegalOperation`, e.g. a transaction on a standalone server. */
const ILLEGAL_OPERATION = 20;

export const TRANSACTIONS_UNAVAILABLE_MESSAGE =
  'The store cannot take orders right now';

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
   * transient conflicts), so it must not change anything outside the
   * transaction. A throw aborts the transaction and is rethrown.
   * @throws ServiceUnavailableException when MongoDB cannot run transactions.
   */
  async run<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    try {
      return await this.connection.transaction(work);
    } catch (error) {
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
