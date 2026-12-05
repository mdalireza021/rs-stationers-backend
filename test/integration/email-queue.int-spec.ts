import { EmailDispatcher } from '../../src/modules/email/email-dispatcher.service.js';
import { EmailTemplate } from '../../src/modules/email/email-message.js';
import {
  type QueuedEmailInput,
  QueuedEmailRepository,
  QueuedEmailStatus,
} from '../../src/modules/email/queued-email.repository.js';
import { QueuedEmail } from '../../src/modules/email/schemas/queued-email.schema.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { ok, TestApp } from './support/test-app.js';

const shipped = (
  queuedEmailId: number,
  change: Partial<QueuedEmailInput> = {},
): QueuedEmailInput => ({
  queuedEmailId,
  template: EmailTemplate.OrderShipped,
  to: `customer${queuedEmailId}@example.com`,
  toName: null,
  subject: `Order RS-00000${queuedEmailId} has shipped`,
  html: '<p>Shipped</p>',
  text: 'Shipped',
  orderId: queuedEmailId,
  customerId: queuedEmailId,
  nextAttemptAt: new Date(Date.now() - 60_000),
  ...change,
});

describe('Email queue against MongoDB', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
  });

  it('sends each due email once when two runs overlap', async () => {
    await store.app
      .get(QueuedEmailRepository)
      .insertMany(Array.from({ length: 10 }, (_, i) => shipped(i + 1)));
    const dispatcher = store.app.get(EmailDispatcher);

    const runs = await Promise.all([
      dispatcher.sendDue(),
      dispatcher.sendDue(),
    ]);

    expect(runs[0].sent + runs[1].sent).toBe(10);
    const sentIds = store.emails.sent
      .map((email) => (email as { queuedEmailId?: number }).queuedEmailId)
      .sort((a, b) => a! - b!);
    expect(sentIds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const stored = await store
      .model<QueuedEmail>(QueuedEmail.name)
      .find({}, { sentAt: 1, sentTries: 1, lockedUntil: 1 })
      .lean()
      .exec();
    for (const email of stored) {
      expect(email).toMatchObject({ sentTries: 1, lockedUntil: null });
      expect(email.sentAt).toBeInstanceOf(Date);
    }
  });

  it("sends an order's emails right after checkout", async () => {
    await store.seedStore();
    await store.model<Product>(Product.name).create(eraser());
    const token = await store.customer(1);
    await store.addToCart(token, 1003, 1).expect(ok);

    await store.confirm(token, 'order-key-0001').expect(ok);
    await store.settle();

    expect(store.emails.sent.map(({ to }) => to).sort()).toEqual([
      'customer1@example.com',
      'owner@rsstationers.test',
    ]);
    expect(
      await store
        .model<QueuedEmail>(QueuedEmail.name)
        .countDocuments({ sentAt: { $ne: null } })
        .exec(),
    ).toBe(2);
  });

  it('sends a recovery link at once and stores no copy of it', async () => {
    await store.seedStore();
    await store.customer(1);

    await store
      .call('post', '/customer/passwordrecovery')
      .send({ Data: { Email: 'customer1@example.com' } })
      .expect(ok);
    await store.settle();

    expect(store.emails.sent).toHaveLength(1);
    const token = /token=([A-Za-z0-9_-]{43})/.exec(
      store.emails.sent[0].text,
    )![1];
    const stored = await store
      .model<QueuedEmail>(QueuedEmail.name)
      .find()
      .lean()
      .exec();
    expect(stored).toEqual([
      expect.objectContaining({
        template: EmailTemplate.PasswordRecovery,
        to: 'customer1@example.com',
        redacted: true,
        sentTries: 1,
        sentAt: expect.any(Date) as unknown,
      }),
    ]);
    expect(JSON.stringify(stored)).not.toContain(token);
    // The job leaves it alone.
    await expect(store.app.get(EmailDispatcher).sendDue()).resolves.toEqual({
      sent: 0,
      failed: 0,
      more: false,
    });
  });

  it('lists emails by status, counting a redacted email failed after one attempt', async () => {
    const emails = store.app.get(QueuedEmailRepository);
    await emails.insertMany([
      shipped(1),
      shipped(2),
      shipped(3),
      shipped(4, { redacted: true }),
      shipped(5, { redacted: true }),
    ]);
    const later = new Date(Date.now() + 60_000);
    await emails.markSent(1, new Date());
    for (let i = 0; i < 3; i++) await emails.markFailed(2, 'refused', later);
    await emails.markFailed(3, 'refused', later);
    await emails.markFailed(4, 'refused', later);

    const ids = async (status: QueuedEmailStatus, q?: string) =>
      (
        await emails.findPage({ status, q }, { pageNumber: 1, pageSize: 10 }, 3)
      ).items.map((email) => email.queuedEmailId);

    await expect(ids(QueuedEmailStatus.Sent)).resolves.toEqual([1]);
    await expect(ids(QueuedEmailStatus.Failed)).resolves.toEqual([4, 2]);
    await expect(ids(QueuedEmailStatus.Queued)).resolves.toEqual([5, 3]);
    await expect(ids(QueuedEmailStatus.Failed, 'CUSTOMER4@')).resolves.toEqual([
      4,
    ]);
  });
});
