import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificationType } from './notification-type.js';
import {
  DEFAULT_ORDER_MESSAGES,
  ORDER_PUSH_EVENTS,
  OrderPushEvent,
} from './order-push.js';
import type { PushItemResolver } from './push-item.resolver.js';
import type { PushTemplateRepository } from './push-template.repository.js';
import { PushTemplateAdminService } from './push-template-admin.service.js';

const form = {
  name: 'Offer',
  title: 'Sale',
  body: 'Big sale',
  itemType: NotificationType.Product,
  itemId: 1001,
};

describe('PushTemplateAdminService', () => {
  const repo = {
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    replace: vi.fn(),
    delete: vi.fn(),
    findEventTemplates: vi.fn(),
    saveEventTemplate: vi.fn(),
    deleteEventTemplate: vi.fn(),
  };
  const items = { problems: vi.fn() };
  let service: PushTemplateAdminService;

  beforeEach(() => {
    vi.clearAllMocks();
    items.problems.mockResolvedValue([]);
    repo.create.mockImplementation((input: object) =>
      Promise.resolve({ templateId: 1, ...input }),
    );
    service = new PushTemplateAdminService(
      repo as unknown as PushTemplateRepository,
      items as unknown as PushItemResolver,
    );
  });

  it('saves a template whose item exists', async () => {
    const created = await service.create(form);

    expect(items.problems).toHaveBeenCalledWith({
      itemType: NotificationType.Product,
      itemId: 1001,
    });
    expect(created).toMatchObject({
      templateId: 1,
      itemType: 10,
      itemId: 1001,
      imageUrl: null,
    });
  });

  it('defaults to opening nothing', async () => {
    await service.create({ name: 'n', title: 't', body: 'b' });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ itemType: 0, itemId: null }),
    );
  });

  it('refuses an item that does not fit or exist, saving nothing', async () => {
    items.problems.mockResolvedValue(['itemId: there is no product 1001']);

    await expect(service.create(form)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update(1, form)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.replace).not.toHaveBeenCalled();
  });

  it('refuses an unknown template to read, replace or delete', async () => {
    repo.findById.mockResolvedValue(null);
    repo.replace.mockResolvedValue(null);
    repo.delete.mockResolvedValue(false);

    await expect(service.get(9)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(9, form)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.delete(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('order pushes', () => {
    it('lists every event, reworded or default, always opening the order', async () => {
      repo.findEventTemplates.mockResolvedValue([
        {
          event: 'shipped',
          title: 'Out!',
          body: 'On {{orderNumber}}',
          enabled: false,
        },
      ]);

      const events = await service.listEvents();

      expect(events.map((e) => e.event)).toEqual(ORDER_PUSH_EVENTS);
      expect(events.find((e) => e.event === OrderPushEvent.Shipped)).toEqual({
        event: 'shipped',
        title: 'Out!',
        body: 'On {{orderNumber}}',
        enabled: false,
        customized: true,
        itemType: NotificationType.Order,
      });
      expect(
        events.find((e) => e.event === OrderPushEvent.Placed),
      ).toMatchObject({
        title: DEFAULT_ORDER_MESSAGES[OrderPushEvent.Placed].title,
        enabled: true,
        customized: false,
      });
    });

    it('saves new wording and resets to the default', async () => {
      repo.saveEventTemplate.mockImplementation((input: object) =>
        Promise.resolve(input),
      );

      const saved = await service.updateEvent('placed', {
        title: 'Hi',
        body: 'Order {{orderNumber}}',
        enabled: true,
      });
      expect(saved).toMatchObject({
        event: 'placed',
        title: 'Hi',
        customized: true,
      });

      const reset = await service.resetEvent('placed');
      expect(repo.deleteEventTemplate).toHaveBeenCalledWith('placed');
      expect(reset).toMatchObject({ customized: false, enabled: true });
    });

    it('refuses an event that does not exist', async () => {
      await expect(
        service.updateEvent('lost', { title: 'a', body: 'b', enabled: true }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.resetEvent('lost')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
