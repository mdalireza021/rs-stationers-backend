import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mongo } from 'mongoose';
import { MongoThrottlerStorage } from './mongo-throttler.storage.js';
import { RateLimit } from './schemas/rate-limit.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });
const failing = (error: Error) => ({
  lean: () => ({ exec: () => Promise.reject(error) }),
});

const duplicateId = () => {
  const error = new mongo.MongoServerError({ message: 'E11000' });
  error.code = 11000;
  error.keyPattern = { _id: 1 };
  return error;
};

describe('MongoThrottlerStorage', () => {
  const model = { findOneAndUpdate: vi.fn() };
  let storage: MongoThrottlerStorage;

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: new Date('2026-12-05T12:00:00Z') });
    const moduleRef = await Test.createTestingModule({
      providers: [
        MongoThrottlerStorage,
        { provide: getModelToken(RateLimit.name), useValue: model },
      ],
    }).compile();
    storage = moduleRef.get(MongoThrottlerStorage);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts the request in one atomic upsert', async () => {
    model.findOneAndUpdate.mockReturnValue(
      lean({
        hits: 2,
        windowEndsAt: new Date('2026-12-05T12:00:45Z'),
        blockedUntil: null,
      }),
    );

    await expect(
      storage.increment('key-1', 60_000, 3, 60_000),
    ).resolves.toEqual({
      totalHits: 2,
      timeToExpire: 45,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'key-1' },
      expect.any(Array),
      { upsert: true, returnDocument: 'after', updatePipeline: true },
    );
  });

  it('counts again when a concurrent first request created the record', async () => {
    model.findOneAndUpdate
      .mockReturnValueOnce(failing(duplicateId()))
      .mockReturnValueOnce(
        lean({
          hits: 4,
          windowEndsAt: new Date('2026-12-05T12:01:00Z'),
          blockedUntil: new Date('2026-12-05T12:05:00Z'),
        }),
      );

    await expect(
      storage.increment('key-1', 60_000, 3, 300_000),
    ).resolves.toMatchObject({ isBlocked: true, timeToBlockExpire: 300 });
    expect(model.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it('passes on other errors, and a second duplicate', async () => {
    model.findOneAndUpdate.mockReturnValue(failing(new Error('down')));
    await expect(storage.increment('key-1', 60_000, 3, 60_000)).rejects.toThrow(
      'down',
    );

    model.findOneAndUpdate.mockReturnValue(failing(duplicateId()));
    await expect(
      storage.increment('key-1', 60_000, 3, 60_000),
    ).rejects.toBeInstanceOf(mongo.MongoServerError);
  });
});
