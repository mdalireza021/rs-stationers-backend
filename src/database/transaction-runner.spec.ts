import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { type ClientSession, type Connection, mongo } from 'mongoose';
import { RetryLaterException } from '../common/exceptions/retry-later.exception.js';
import {
  isTransactionsUnsupported,
  MAX_TRANSACTION_ATTEMPTS,
  STORE_BUSY_MESSAGE,
  TRANSACTION_RETRY_BUDGET_MS,
  TransactionRunner,
} from './transaction-runner.js';

const serverError = (code: number, message: string) =>
  new mongo.MongoServerError({ code, message, errmsg: message });

const NOT_A_REPLICA_SET =
  'Transaction numbers are only allowed on a replica set member or mongos';

/** What the driver throws for a transaction on a standalone server. */
const standaloneError = () => {
  const message =
    'This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.';
  return new mongo.MongoServerError({
    message,
    errmsg: message,
    originalError: serverError(20, NOT_A_REPLICA_SET),
  });
};

/** A write conflict, which MongoDB retries the transaction for. */
const writeConflict = () => {
  const error = new mongo.MongoServerError({
    code: 112,
    message: 'WriteConflict',
    errmsg: 'WriteConflict',
  });
  error.addErrorLabel('TransientTransactionError');
  return error;
};

/** Runs `fn` again while it fails with a transient error, as the driver does. */
const retryingTransaction = (
  session: ClientSession,
): Connection['transaction'] =>
  (async (fn: (s: ClientSession) => Promise<unknown>) => {
    for (;;) {
      try {
        return await fn(session);
      } catch (error) {
        if (
          error instanceof mongo.MongoError &&
          error.hasErrorLabel('TransientTransactionError')
        ) {
          continue;
        }
        throw error;
      }
    }
  }) as unknown as Connection['transaction'];

describe('TransactionRunner', () => {
  const session = {} as ClientSession;
  const runnerWith = (transaction: Connection['transaction']) =>
    new TransactionRunner({ transaction } as Connection);

  it('runs the work in a transaction and returns its result', async () => {
    const transaction = vi.fn((work: (s: ClientSession) => Promise<unknown>) =>
      work(session),
    );
    const work = vi.fn().mockResolvedValue(42);

    await expect(
      runnerWith(transaction as unknown as Connection['transaction']).run(work),
    ).resolves.toBe(42);
    expect(work).toHaveBeenCalledWith(session);
  });

  it('lets MongoDB retry a conflict, up to the attempts allowed', async () => {
    const work = vi
      .fn()
      .mockRejectedValueOnce(writeConflict())
      .mockResolvedValueOnce('placed');

    await expect(
      runnerWith(retryingTransaction(session)).run(work),
    ).resolves.toBe('placed');
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('gives up with a 503 and Retry-After when the conflicts go on', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const work = vi.fn().mockRejectedValue(writeConflict());

    const run = runnerWith(retryingTransaction(session)).run(work);
    await expect(run).rejects.toBeInstanceOf(RetryLaterException);
    await expect(run).rejects.toMatchObject({
      message: STORE_BUSY_MESSAGE,
      retryAfterSeconds: 1,
    });
    await run.catch((error: RetryLaterException) => {
      expect(error.getStatus()).toBe(503);
    });
    expect(work).toHaveBeenCalledTimes(MAX_TRANSACTION_ATTEMPTS);
  });

  it('starts no retry once its time is up', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let ms = 0;
    // Each run takes 6 seconds, then conflicts.
    const work = vi.fn(() => {
      ms += 6000;
      return Promise.reject(writeConflict());
    });

    await expect(
      runnerWith(retryingTransaction(session)).run(work, () => ms),
    ).rejects.toBeInstanceOf(RetryLaterException);
    expect(work).toHaveBeenCalledTimes(
      Math.ceil(TRANSACTION_RETRY_BUDGET_MS / 6000),
    );
  });

  it('answers 503 when MongoDB is not a replica set', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const transaction = vi.fn().mockRejectedValue(standaloneError());

    await expect(
      runnerWith(transaction).run(() => Promise.resolve()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rethrows any other error', async () => {
    const failure = new Error('boom');
    await expect(
      runnerWith(vi.fn().mockRejectedValue(failure)).run(() =>
        Promise.resolve(),
      ),
    ).rejects.toBe(failure);
  });

  it('recognises only the replica set error', () => {
    expect(isTransactionsUnsupported(standaloneError())).toBe(true);
    expect(isTransactionsUnsupported(serverError(20, NOT_A_REPLICA_SET))).toBe(
      true,
    );
    expect(isTransactionsUnsupported(serverError(20, 'Other'))).toBe(false);
    expect(isTransactionsUnsupported(serverError(11000, 'replica set'))).toBe(
      false,
    );
    expect(isTransactionsUnsupported(new Error('replica set'))).toBe(false);
    expect(
      isTransactionsUnsupported(
        new mongo.MongoServerError({
          message: 'Wrapped',
          originalError: serverError(11000, 'duplicate key'),
        }),
      ),
    ).toBe(false);
  });
});
