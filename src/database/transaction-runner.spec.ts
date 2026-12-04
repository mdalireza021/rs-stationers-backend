import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { type ClientSession, type Connection, mongo } from 'mongoose';
import {
  isTransactionsUnsupported,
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
