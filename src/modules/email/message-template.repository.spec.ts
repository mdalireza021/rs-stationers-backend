import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { messageTemplates } from '../../database/schema/email.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { EmailTemplate } from './email-message.js';
import { MessageTemplateRepository } from './message-template.repository.js';

describe('MessageTemplateRepository', () => {
  let testDb: TestDatabase;
  let repo: MessageTemplateRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new MessageTemplateRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(messageTemplates);
  });

  it('creates on first save, updates on the second', async () => {
    const name = EmailTemplate.OrderShipped;
    await repo.save(name, { subject: 'a', body: 'b', isActive: true });
    const saved = await repo.save(name, {
      subject: 'a2',
      body: 'b2',
      isActive: false,
    });
    expect(saved).toMatchObject({ name, subject: 'a2', isActive: false });
    expect(await repo.findAll()).toHaveLength(1);
    expect((await repo.findAll())[0]).not.toHaveProperty('body');
  });

  it('finds only active templates by name', async () => {
    await repo.save(EmailTemplate.OrderShipped, {
      subject: 's',
      body: 'b',
      isActive: true,
    });
    await repo.save(EmailTemplate.OrderDelivered, {
      subject: 's',
      body: 'b',
      isActive: false,
    });
    const found = await repo.findActive([
      EmailTemplate.OrderShipped,
      EmailTemplate.OrderDelivered,
    ]);
    expect(found.map((t) => t.name)).toEqual([EmailTemplate.OrderShipped]);
    expect(await repo.findActive([])).toEqual([]);
  });

  it('finds and deletes by name', async () => {
    const name = EmailTemplate.OrderCancelled;
    expect(await repo.findByName(name)).toBeNull();
    await repo.save(name, { subject: 's', body: 'b', isActive: true });
    expect(await repo.findByName(name)).toMatchObject({ subject: 's' });
    expect(await repo.delete(name)).toBe(true);
    expect(await repo.delete(name)).toBe(false);
  });
});
