import { EmailDispatcher } from '../../src/modules/email/email-dispatcher.service.js';
import { EmailTemplate } from '../../src/modules/email/email-message.js';
import { QueuedEmailRepository } from '../../src/modules/email/queued-email.repository.js';
import { QueuedEmail } from '../../src/modules/email/schemas/queued-email.schema.js';
import { TestApp } from './support/test-app.js';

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
    const due = new Date(Date.now() - 60_000);
    await store.app.get(QueuedEmailRepository).insertMany(
      Array.from({ length: 10 }, (_, i) => ({
        queuedEmailId: i + 1,
        template: EmailTemplate.OrderShipped,
        to: `customer${i + 1}@example.com`,
        toName: null,
        subject: `Order RS-00000${i + 1} has shipped`,
        html: '<p>Shipped</p>',
        text: 'Shipped',
        orderId: i + 1,
        customerId: i + 1,
        nextAttemptAt: due,
      })),
    );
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
});
