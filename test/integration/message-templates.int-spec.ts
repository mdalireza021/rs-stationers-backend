import { EmailTemplate } from '../../src/modules/email/email-message.js';
import { MessageTemplateService } from '../../src/modules/email/message-template.service.js';
import { MessageTemplateRecord } from '../../src/modules/email/schemas/message-template.schema.js';
import { ok, statuses, TestApp } from './support/test-app.js';

const SHIPPED = EmailTemplate.OrderShipped;

/** Message templates against MongoDB: one per email, even under racing saves. */
describe('Message templates against MongoDB', () => {
  let store: TestApp;
  let admin: string;

  const save = (subject: string, isActive = true) =>
    store
      .call('put', `/admin/message-templates/${SHIPPED}`, { token: admin })
      .send({ subject, body: '<p>Hi %Order.CustomerFirstName%</p>', isActive });

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
  });

  it('keeps one template per email when saves race', async () => {
    const codes = await statuses([
      save('First %Order.OrderNumber%'),
      save('Second %Order.OrderNumber%'),
      save('Third %Order.OrderNumber%'),
    ]);
    expect(codes).toEqual([200, 200, 200]);

    const saved = await store
      .model<MessageTemplateRecord>(MessageTemplateRecord.name)
      .find({ name: SHIPPED })
      .lean();
    expect(saved).toHaveLength(1);

    const res = await store.call('get', '/admin/message-templates', {
      token: admin,
    });
    ok(res);
    expect(
      (
        res.body as { data: { name: string; customized: boolean }[] }
      ).data.filter((item) => item.customized),
    ).toHaveLength(1);
  });

  it('words an email by the active template and not by an inactive one', async () => {
    const templates = store.app.get(MessageTemplateService);
    const shipped = {
      template: SHIPPED,
      to: 'jane@example.com',
      toName: null,
      subject: 'Coded',
      html: '<p>Coded</p>',
      text: 'Coded',
      orderId: 1,
      customerId: 1,
      tokens: { 'Order.OrderNumber': 'RS-000001' },
    };
    const names = { name: 'Rs Stationers', websiteUrl: null };

    ok(await save('Shipped %Order.OrderNumber%'));
    let [email] = await templates.compose([shipped], names);
    expect(email.subject).toBe('Shipped RS-000001');

    ok(await save('Shipped %Order.OrderNumber%', false));
    [email] = await templates.compose([shipped], names);
    expect(email.subject).toBe('Coded');
  });
});
