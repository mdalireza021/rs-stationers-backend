import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { EmailTemplate } from './email-message.js';
import {
  QueuedEmailRepository,
  QueuedEmailStatus,
} from './queued-email.repository.js';
import { QueuedEmail } from './schemas/queued-email.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });
const now = new Date('2026-12-05T12:00:00Z');
const session = { id: 'session' };

describe('QueuedEmailRepository', () => {
  const find = { sort: vi.fn(), skip: vi.fn(), limit: vi.fn(), lean: vi.fn() };
  const model = {
    insertMany: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    findOne: vi.fn(),
  };
  let repository: QueuedEmailRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    model.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));
    model.find.mockReturnValue(find);
    find.sort.mockReturnValue(find);
    find.skip.mockReturnValue(find);
    find.limit.mockReturnValue(find);
    find.lean.mockReturnValue(exec([]));
    model.countDocuments.mockReturnValue(exec(0));
    const moduleRef = await Test.createTestingModule({
      providers: [
        QueuedEmailRepository,
        { provide: getModelToken(QueuedEmail.name), useValue: model },
      ],
    }).compile();
    repository = moduleRef.get(QueuedEmailRepository);
  });

  it('saves the emails unsent, in the transaction', async () => {
    const email = {
      template: EmailTemplate.OrderShipped,
      to: 'jane@example.com',
      toName: null,
      subject: 'Shipped',
      html: '<p>Shipped</p>',
      text: 'Shipped',
      orderId: 7,
      customerId: 5,
      queuedEmailId: 12,
      nextAttemptAt: now,
    };

    await repository.insertMany([email], session as never);
    expect(model.insertMany).toHaveBeenCalledWith(
      [{ ...email, sentTries: 0, sentAt: null }],
      { session },
    );

    await repository.insertMany([]);
    expect(model.insertMany).toHaveBeenCalledTimes(1);
  });

  it('claims the longest-waiting due email that no run holds', async () => {
    model.findOneAndUpdate.mockReturnValue(lean(null));
    const lockedUntil = new Date(now.getTime() + 120_000);

    await expect(repository.claimNext(now, lockedUntil, 3)).resolves.toBe(null);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      {
        sentAt: null,
        sentTries: { $lt: 3 },
        nextAttemptAt: { $lte: now },
        redacted: { $ne: true },
        $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
      },
      { $set: { lockedUntil } },
      { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
    );
  });

  it('records a sent email and a failed attempt', async () => {
    await repository.markSent(12, now);
    expect(model.updateOne).toHaveBeenCalledWith(
      { queuedEmailId: 12 },
      {
        $set: { sentAt: now, lockedUntil: null, lastError: null },
        $inc: { sentTries: 1 },
      },
    );

    const later = new Date(now.getTime() + 300_000);
    await repository.markFailed(12, 'refused', later);
    expect(model.updateOne).toHaveBeenLastCalledWith(
      { queuedEmailId: 12 },
      {
        $set: { lockedUntil: null, lastError: 'refused', nextAttemptAt: later },
        $inc: { sentTries: 1 },
      },
    );
  });

  const triedRedacted = { redacted: true, sentTries: { $gte: 1 } };

  it.each([
    [
      QueuedEmailStatus.Queued,
      { sentAt: null, sentTries: { $lt: 3 }, $nor: [triedRedacted] },
    ],
    [QueuedEmailStatus.Sent, { sentAt: { $ne: null } }],
    [
      QueuedEmailStatus.Failed,
      { sentAt: null, $or: [{ sentTries: { $gte: 3 } }, triedRedacted] },
    ],
  ])('lists %s emails without their bodies', async (status, filter) => {
    await repository.findPage({ status }, { pageNumber: 2, pageSize: 10 }, 3);

    expect(model.find).toHaveBeenCalledWith(filter, { html: 0, text: 0 });
    expect(find.sort).toHaveBeenCalledWith({ queuedEmailId: -1 });
    expect(find.skip).toHaveBeenCalledWith(10);
    expect(find.limit).toHaveBeenCalledWith(10);
    expect(model.countDocuments).toHaveBeenCalledWith(filter);
  });

  it('filters by order and finds text in the recipient or subject', async () => {
    await repository.findPage(
      { orderId: 7, q: 'jane+1' },
      { pageNumber: 1, pageSize: 20 },
      3,
    );
    expect(model.find).toHaveBeenCalledWith(
      {
        $and: [
          { orderId: 7 },
          { $or: [{ to: /jane\+1/i }, { subject: /jane\+1/i }] },
        ],
      },
      { html: 0, text: 0 },
    );

    await repository.findPage({}, { pageNumber: 1, pageSize: 20 }, 3);
    expect(model.find).toHaveBeenLastCalledWith({}, { html: 0, text: 0 });
  });
});
