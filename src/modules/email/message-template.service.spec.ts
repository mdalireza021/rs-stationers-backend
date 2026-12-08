import { Logger } from '@nestjs/common';
import type { MockInstance } from 'vitest';
import { type EmailMessage, EmailTemplate } from './email-message.js';
import type { MessageTemplateRepository } from './message-template.repository.js';
import { MessageTemplateService } from './message-template.service.js';

const store = { name: 'Rs Stationers', websiteUrl: null };

const message = (
  template: EmailTemplate,
  tokens?: EmailMessage['tokens'],
): EmailMessage => ({
  template,
  to: 'jane@example.com',
  toName: 'Jane',
  subject: 'Coded subject',
  html: '<p>Coded</p>',
  text: 'Coded',
  orderId: 7,
  customerId: 5,
  ...(tokens ? { tokens } : {}),
});

const shipped = {
  name: EmailTemplate.OrderShipped,
  subject: '%Order.OrderNumber% is on its way from %Store.Name%',
  body: '<p>Hi %Order.CustomerFirstName%</p>',
};

describe('MessageTemplateService', () => {
  const findActive = vi.fn();
  let warn: MockInstance;
  const service = new MessageTemplateService({
    findActive,
  } as unknown as MessageTemplateRepository);

  beforeEach(() => {
    findActive.mockReset();
    warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('words a message by the active template of its email, and drops the tokens', async () => {
    findActive.mockResolvedValue([shipped]);

    const [email] = await service.compose(
      [
        message(EmailTemplate.OrderShipped, {
          'Order.OrderNumber': 'RS-000007',
          'Order.CustomerFirstName': 'Jane',
        }),
      ],
      store,
    );

    expect(findActive).toHaveBeenCalledWith([EmailTemplate.OrderShipped]);
    expect(email.subject).toBe('RS-000007 is on its way from Rs Stationers');
    expect(email.text).toBe('Hi Jane\n\nRs Stationers');
    expect(email).toMatchObject({ to: 'jane@example.com', orderId: 7 });
    expect(email).not.toHaveProperty('tokens');
  });

  it('keeps the coded email without an active template', async () => {
    findActive.mockResolvedValue([]);
    const coded = message(EmailTemplate.OrderShipped, { 'Order.X': 'y' });

    const [email] = await service.compose([coded], store);

    expect(email).toEqual({ ...coded, tokens: undefined });
    expect(email.subject).toBe('Coded subject');
  });

  it('does not look templates up for messages without tokens', async () => {
    const coded = message(EmailTemplate.OrderShipped);

    await expect(service.compose([coded], store)).resolves.toEqual([coded]);
    expect(findActive).not.toHaveBeenCalled();
  });

  it('sends the coded emails when the templates cannot be read', async () => {
    findActive.mockRejectedValue(
      new Error('connect mongodb://admin:secret@db failed'),
    );
    const coded = message(EmailTemplate.OrderShipped, { 'Order.X': 'y' });

    const [email] = await service.compose([coded], store);

    expect(email.subject).toBe('Coded subject');
    expect(warn).toHaveBeenCalledWith(expect.not.stringContaining('secret'));
  });

  it('sends the coded email when the template fills in empty', async () => {
    findActive.mockResolvedValue([
      { ...shipped, subject: '%Order.CustomerNote%' },
    ]);
    const coded = message(EmailTemplate.OrderShipped, {
      'Order.CustomerNote': '',
    });

    const [email] = await service.compose([coded], store);

    expect(email.subject).toBe('Coded subject');
  });
});
