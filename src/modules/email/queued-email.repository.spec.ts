import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { queuedEmails } from '../../database/schema/email.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { EmailTemplate } from './email-message.js';
import {
  QueuedEmailRepository,
  QueuedEmailStatus,
  type QueuedEmailInput,
} from './queued-email.repository.js';

const now = new Date('2026-06-01T12:00:00Z');
const later = new Date('2026-06-01T12:05:00Z');

let nextId = 1;
const email = (extra: Partial<QueuedEmailInput> = {}): QueuedEmailInput => ({
  queuedEmailId: nextId++,
  template: EmailTemplate.OrderPlacedCustomer,
  to: 'a@example.com',
  toName: null,
  subject: 'Hello',
  html: '<p>hi</p>',
  text: 'hi',
  orderId: null,
  customerId: null,
  nextAttemptAt: new Date('2026-06-01T11:00:00Z'),
  ...extra,
});

describe('QueuedEmailRepository', () => {
  let testDb: TestDatabase;
  let repo: QueuedEmailRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new QueuedEmailRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(queuedEmails);
  });

  it('claims the longest-waiting due email, counting the attempt', async () => {
    await repo.insertMany([
      email({
        nextAttemptAt: new Date('2026-06-01T11:30:00Z'),
        subject: 'newer',
      }),
      email({
        nextAttemptAt: new Date('2026-06-01T10:00:00Z'),
        subject: 'older',
      }),
      email({
        nextAttemptAt: new Date('2026-06-02T00:00:00Z'),
        subject: 'not due',
      }),
      email({ redacted: true, subject: 'redacted' }),
    ]);
    const claimed = await repo.claimNext(now, later, 3);
    expect(claimed).toMatchObject({ subject: 'older', sentTries: 1 });
    expect(claimed?.claimId).toBeTruthy();
    expect((await repo.claimNext(now, later, 3))?.subject).toBe('newer');
    expect(await repo.claimNext(now, later, 3)).toBeNull();
  });

  it('hands one email to only one of many concurrent claimers', async () => {
    await repo.insertMany([email()]);
    const claims = await Promise.all(
      Array.from({ length: 6 }, () => repo.claimNext(now, later, 3)),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it('reclaims an email once its lock expired, until max tries', async () => {
    await repo.insertMany([email()]);
    await repo.claimNext(now, later, 2);
    expect(await repo.claimNext(now, later, 2)).toBeNull();
    expect((await repo.claimNext(later, later, 2))?.sentTries).toBe(2);
    expect(
      await repo.claimNext(new Date('2026-06-02T00:00:00Z'), later, 2),
    ).toBeNull();
  });

  it('marks sent once, and failed only for the claim that holds it', async () => {
    await repo.insertMany([email({ queuedEmailId: 100 })]);
    const claimed = await repo.claimNext(now, later, 3);
    expect(await repo.markFailed(100, 'other-claim', 'boom', later)).toBe(
      false,
    );
    expect(await repo.markFailed(100, claimed!.claimId, 'boom', later)).toBe(
      true,
    );
    expect((await repo.findById(100))?.lastError).toBe('boom');
    await repo.markSent(100, now);
    await repo.markSent(100, later);
    expect((await repo.findById(100))?.sentAt).toEqual(now);
    expect(await repo.markFailed(100, claimed!.claimId, 'x', later)).toBe(
      false,
    );
  });

  it('saves an immediately-claimed email as already tried once', async () => {
    await repo.insertMany([email({ queuedEmailId: 200, claimId: 'c1' })]);
    expect(await repo.findById(200)).toMatchObject({
      sentTries: 1,
      claimId: 'c1',
    });
  });

  it('lists by status, order and text without bodies', async () => {
    await repo.insertMany([
      email({ queuedEmailId: 1, subject: 'Order 7', orderId: 7 }),
      email({ queuedEmailId: 2, subject: 'sent one' }),
      email({ queuedEmailId: 3, subject: 'exhausted' }),
      email({ queuedEmailId: 4, subject: 'redacted', redacted: true }),
    ]);
    await repo.markSent(2, now);
    await testDb.db
      .update(queuedEmails)
      .set({ sentTries: 3 })
      .where(eq(queuedEmails.queuedEmailId, 3));
    await testDb.db
      .update(queuedEmails)
      .set({ sentTries: 1 })
      .where(eq(queuedEmails.queuedEmailId, 4));
    const page = { pageNumber: 1, pageSize: 10 };
    const ids = async (status: QueuedEmailStatus) =>
      (await repo.findPage({ status }, page, 3)).items.map(
        (e) => e.queuedEmailId,
      );
    expect(await ids(QueuedEmailStatus.Sent)).toEqual([2]);
    expect(await ids(QueuedEmailStatus.Queued)).toEqual([1]);
    expect((await ids(QueuedEmailStatus.Failed)).sort()).toEqual([3, 4]);
    const byOrder = await repo.findPage({ orderId: 7 }, page, 3);
    expect(byOrder.items[0]).not.toHaveProperty('html');
    expect((await repo.findPage({ q: 'EXHAUST' }, page, 3)).totalCount).toBe(1);
  });
});
