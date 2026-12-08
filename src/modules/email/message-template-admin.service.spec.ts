import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EmailTemplate } from './email-message.js';
import type { EmailOutbox } from './email-outbox.service.js';
import { MessageTemplateAdminService } from './message-template-admin.service.js';
import type { MessageTemplateRepository } from './message-template.repository.js';
import { DEFAULT_TEMPLATES } from './templates/default-templates.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };
const updatedAt = new Date('2026-12-05T12:00:00Z');

describe('MessageTemplateAdminService', () => {
  const repository = {
    findAll: vi.fn(),
    findByName: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  };
  const service = new MessageTemplateAdminService(
    repository as unknown as MessageTemplateRepository,
    { store } as unknown as EmailOutbox,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('lists every email, with its saved template if any', async () => {
    repository.findAll.mockResolvedValue([
      {
        name: EmailTemplate.OrderShipped,
        subject: 'Shipped!',
        isActive: false,
        updatedAt,
      },
    ]);

    const list = await service.list();

    expect(list.map((item) => item.name)).toEqual(Object.values(EmailTemplate));
    expect(
      list.find((i) => i.name === EmailTemplate.OrderShipped),
    ).toMatchObject({
      customized: true,
      isActive: false,
      subject: 'Shipped!',
      updatedAt,
    });
    expect(list.find((i) => i.name === EmailTemplate.OrderDelivered)).toEqual({
      name: EmailTemplate.OrderDelivered,
      description: expect.any(String) as string,
      customized: false,
      isActive: false,
      subject: DEFAULT_TEMPLATES[EmailTemplate.OrderDelivered].subject,
      updatedAt: null,
    });
  });

  it('shows the starter and the tokens, and the saved template when there is one', async () => {
    repository.findByName.mockResolvedValue(null);

    const dto = await service.get(EmailTemplate.PasswordRecovery);

    expect(dto.template).toBeNull();
    expect(dto.default).toEqual(
      DEFAULT_TEMPLATES[EmailTemplate.PasswordRecovery],
    );
    expect(dto.tokens).toContainEqual({
      token: '%Customer.PasswordRecoveryURL%',
      description: expect.any(String) as string,
      example: expect.any(String) as string,
      bodyOnly: true,
      required: true,
    });
    expect(dto.tokens).toContainEqual(
      expect.objectContaining({ token: '%Store.Name%', bodyOnly: false }),
    );
  });

  it('answers 404 for a name that is no email', async () => {
    await expect(service.get('Nope')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.revert('x'.repeat(500))).rejects.toMatchObject({
      response: { errors: ['The store sends no such email'] },
    });
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it('saves the sanitized body, active by default', async () => {
    repository.save.mockImplementation((name: string, input: object) =>
      Promise.resolve({ name, ...input, updatedAt }),
    );

    const dto = await service.save(EmailTemplate.OrderShipped, {
      subject: 'Order %Order.OrderNumber% shipped',
      body: '<p onclick="x()">Hi %Order.CustomerFirstName%</p><script>x()</script>',
    });

    expect(repository.save).toHaveBeenCalledWith(EmailTemplate.OrderShipped, {
      subject: 'Order %Order.OrderNumber% shipped',
      body: '<p>Hi %Order.CustomerFirstName%</p>',
      isActive: true,
    });
    expect(dto.template).toEqual({
      subject: 'Order %Order.OrderNumber% shipped',
      body: '<p>Hi %Order.CustomerFirstName%</p>',
      isActive: true,
      updatedAt,
    });
  });

  it('refuses a template with unknown tokens, saving nothing', async () => {
    await expect(
      service.save(EmailTemplate.OrderShipped, {
        subject: 'x',
        body: '<p>%Order.Nope%</p>',
      }),
    ).rejects.toMatchObject({
      response: {
        message: 'The message template is not valid',
        errors: [
          'body: %Order.Nope% is not a token of ShipmentSent.CustomerNotification',
        ],
      },
    });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('reverts by deleting, whether or not there was a template', async () => {
    repository.delete.mockResolvedValue(false);

    const dto = await service.revert(EmailTemplate.OrderShipped);

    expect(repository.delete).toHaveBeenCalledWith(EmailTemplate.OrderShipped);
    expect(dto.template).toBeNull();
  });

  it('previews with the examples and the store, saving nothing', () => {
    const preview = service.preview(EmailTemplate.OrderShipped, {
      subject: 'Order %Order.OrderNumber% from %Store.Name%',
      body: '<p>Hi %Order.CustomerFirstName%</p>%Order.Products%',
    });

    expect(preview.subject).toBe('Order RS-000123 from Rs Stationers');
    expect(preview.text).toContain('Hi Jane');
    expect(preview.text).toContain('Total: tk 3,320.00');
    expect(preview.html).toContain('Rs Stationers · https://rs.example');
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('checks a preview as saving would', () => {
    expect(() =>
      service.preview(EmailTemplate.PasswordRecovery, {
        subject: 'x',
        body: '<p>no link</p>',
      }),
    ).toThrow(BadRequestException);
  });
});
