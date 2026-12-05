import { ID_SEQUENCES, IdSequenceService } from './id-sequence.service.js';
import type { Counter } from './schemas/counter.schema.js';

describe('IdSequenceService', () => {
  const findOneAndUpdate = vi.fn();
  const updateOne = vi.fn();
  const counters = { findOneAndUpdate, updateOne };
  const service = new IdSequenceService(
    counters as unknown as ConstructorParameters<typeof IdSequenceService>[0],
  );

  const query = <T>(value: T) => ({
    lean: () => ({ exec: () => Promise.resolve(value) }),
    exec: () => Promise.resolve(value),
  });

  beforeEach(() => {
    findOneAndUpdate.mockReset();
    updateOne.mockReset();
  });

  it('increments the named counter atomically, creating it on first use', async () => {
    findOneAndUpdate.mockReturnValue(
      query<Counter>({ _id: ID_SEQUENCES.CUSTOMER, seq: 8 }),
    );

    await expect(service.next(ID_SEQUENCES.CUSTOMER)).resolves.toBe(8);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'customerId' },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
  });

  it('reserves several ids in one increment', async () => {
    findOneAndUpdate.mockReturnValue(
      query<Counter>({ _id: ID_SEQUENCES.QUEUED_EMAIL, seq: 9 }),
    );

    await expect(
      service.reserve(ID_SEQUENCES.QUEUED_EMAIL, 2),
    ).resolves.toEqual([8, 9]);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'queuedEmailId' },
      { $inc: { seq: 2 } },
      { upsert: true, returnDocument: 'after' },
    );

    await expect(
      service.reserve(ID_SEQUENCES.QUEUED_EMAIL, 0),
    ).resolves.toEqual([]);
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('only ever raises a counter to a seeded id', async () => {
    updateOne.mockReturnValue(query({}));

    await service.ensureAtLeast(ID_SEQUENCES.DISTRICT, 64);

    expect(updateOne).toHaveBeenCalledWith(
      { _id: 'districtId' },
      { $max: { seq: 64 } },
      { upsert: true },
    );
  });
});
