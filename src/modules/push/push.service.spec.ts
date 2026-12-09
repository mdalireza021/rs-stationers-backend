import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { MobileDeviceRepository } from '../mobile-api/mobile-device.repository.js';
import type { SettingsService } from '../settings/settings.service.js';
import { CampaignTarget, type SendCampaignDto } from './dto/push.dto.js';
import {
  type FcmSendResult,
  type FcmService,
  PushUnavailableError,
} from './fcm.service.js';
import { NotificationType } from './notification-type.js';
import { OrderPushEvent } from './order-push.js';
import type { PushItemResolver } from './push-item.resolver.js';
import type { PushNotificationRepository } from './push-notification.repository.js';
import type { PushTemplateRepository } from './push-template.repository.js';
import {
  finalStatus,
  maskToken,
  PUSH_BATCH_SIZE,
  PushService,
} from './push.service.js';
import { type PushNotification, PushStatus } from './schemas/push.schema.js';

const now = new Date('2026-12-09T10:00:00Z');

const row = (patch: Partial<PushNotification> = {}): PushNotification => ({
  pushNotificationId: 12,
  kind: 'campaign',
  target: 'all',
  targetValue: null,
  event: null,
  title: 'Sale',
  body: 'Big sale',
  imageUrl: null,
  itemType: 0,
  itemId: null,
  status: 'sending',
  sentCount: 0,
  failedCount: 0,
  totalAudience: 3,
  cursor: 0,
  error: null,
  idempotencyKey: null,
  createdByCustomerId: 1,
  createdAt: now,
  updatedAt: now,
  ...patch,
});

const ok = (
  sent: number,
  patch: Partial<FcmSendResult> = {},
): FcmSendResult => ({
  sent,
  failed: 0,
  invalidTokens: [],
  firstError: null,
  ...patch,
});

const device = (id: number) => ({
  mobileDeviceId: id,
  subscriptionId: `token-${id}-abcdefgh`,
});

const order = {
  orderId: 7,
  customOrderNumber: 'RS-000007',
  customerId: 42,
  orderTotal: 150,
  shippingAddress: { fullName: 'Jane Doe' } as never,
};

describe('PushService', () => {
  const settings = { getPushSettings: vi.fn() };
  const devices = {
    countAndroid: vi.fn(),
    findAndroidTokens: vi.fn(),
    findAndroidBySubscriptionId: vi.fn(),
    deleteBySubscriptionIds: vi.fn(),
  };
  const history = {
    create: vi.fn(),
    findById: vi.fn(),
    findByIdempotencyKey: vi.fn(),
    claimBatch: vi.fn(),
    recordBatch: vi.fn(),
    findPage: vi.fn(),
  };
  const templates = { findById: vi.fn(), findEventTemplate: vi.fn() };
  const items = { problems: vi.fn() };
  const fcm = { send: vi.fn() };
  const background = {
    run: vi.fn((_name: string, work: () => Promise<unknown>) => void work()),
  };
  let service: PushService;

  beforeEach(() => {
    vi.clearAllMocks();
    settings.getPushSettings.mockResolvedValue({ pushEnabled: true });
    devices.countAndroid.mockResolvedValue(3);
    devices.findAndroidTokens.mockResolvedValue([
      device(1),
      device(2),
      device(3),
    ]);
    history.findByIdempotencyKey.mockResolvedValue(null);
    history.create.mockImplementation((input: object) =>
      Promise.resolve(row(input as Partial<PushNotification>)),
    );
    history.claimBatch.mockImplementation(
      (id: number, _from: number, to: number) =>
        Promise.resolve(row({ pushNotificationId: id, cursor: to })),
    );
    history.recordBatch.mockImplementation(
      (_id: number, batch: { sent: number; failed: number }, status: string) =>
        Promise.resolve(
          row({ sentCount: batch.sent, failedCount: batch.failed, status }),
        ),
    );
    templates.findById.mockResolvedValue(null);
    templates.findEventTemplate.mockResolvedValue(null);
    items.problems.mockResolvedValue([]);
    fcm.send.mockResolvedValue(ok(3));
    service = new PushService(
      settings as unknown as SettingsService,
      devices as unknown as MobileDeviceRepository,
      history as unknown as PushNotificationRepository,
      templates as unknown as PushTemplateRepository,
      items as unknown as PushItemResolver,
      fcm as unknown as FcmService,
      background,
    );
  });

  describe('sendCampaign to everyone', () => {
    const request = {
      target: CampaignTarget.All,
      title: 'Sale',
      body: 'Big sale',
    } as SendCampaignDto;

    it('sends the title, body and item to every Android device', async () => {
      const result = await service.sendCampaign(
        { ...request, itemType: NotificationType.Product, itemId: 1001 },
        1,
        null,
      );

      expect(fcm.send).toHaveBeenCalledWith(
        ['token-1-abcdefgh', 'token-2-abcdefgh', 'token-3-abcdefgh'],
        expect.objectContaining({
          title: 'Sale',
          body: 'Big sale',
          data: { itemType: '10', itemId: '1001' },
        }),
      );
      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'campaign',
          target: 'all',
          itemType: 10,
          itemId: 1001,
          totalAudience: 3,
          createdByCustomerId: 1,
        }),
      );
      expect(result.status).toBe(PushStatus.Sent);
      expect(result.sentCount).toBe(3);
    });

    it('refuses while push is turned off, sending and recording nothing', async () => {
      settings.getPushSettings.mockResolvedValue({ pushEnabled: false });

      await expect(
        service.sendCampaign(request, 1, null),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(fcm.send).not.toHaveBeenCalled();
      expect(history.create).not.toHaveBeenCalled();
    });

    it('starts from a template and lets the request override it', async () => {
      templates.findById.mockResolvedValue({
        title: 'T title',
        body: 'T body',
        imageUrl: 'https://x/y.jpg',
        itemType: 20,
        itemId: 4,
      });

      await service.sendCampaign(
        { target: CampaignTarget.All, templateId: 1, body: 'Own body' },
        1,
        null,
      );

      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'T title',
          body: 'Own body',
          imageUrl: 'https://x/y.jpg',
          itemType: 20,
          itemId: 4,
        }),
      );
    });

    it('replaces the template item when the request names an item type', async () => {
      templates.findById.mockResolvedValue({
        title: 't',
        body: 'b',
        imageUrl: null,
        itemType: 20,
        itemId: 4,
      });

      await service.sendCampaign(
        {
          target: CampaignTarget.All,
          templateId: 1,
          itemType: NotificationType.Account,
        },
        1,
        null,
      );

      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({ itemType: 50, itemId: null }),
      );
    });

    it('refuses an unknown template', async () => {
      await expect(
        service.sendCampaign(
          { target: CampaignTarget.All, templateId: 9 },
          1,
          null,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a message without title and body, and an item that does not exist', async () => {
      items.problems.mockResolvedValue(['itemId: there is no product 5']);

      await expect(
        service.sendCampaign(
          {
            target: CampaignTarget.All,
            itemType: NotificationType.Product,
            itemId: 5,
          },
          1,
          null,
        ),
      ).rejects.toMatchObject({
        response: {
          errors: [
            'title is required without a template',
            'body is required without a template',
            'itemId: there is no product 5',
          ],
        },
      });
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it('records a send to nobody as skipped', async () => {
      devices.countAndroid.mockResolvedValue(0);

      const result = await service.sendCampaign(request, 1, null);

      expect(result.status).toBe(PushStatus.Skipped);
      expect(result.error).toBe('NO_DEVICES');
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it('returns the first send for a repeated idempotency key', async () => {
      history.findByIdempotencyKey.mockResolvedValue(
        row({ status: 'sent', sentCount: 3 }),
      );

      const result = await service.sendCampaign(request, 1, 'key-1');

      expect(result.sentCount).toBe(3);
      expect(fcm.send).not.toHaveBeenCalled();
      expect(history.create).not.toHaveBeenCalled();
    });

    it('returns the other send when the same key arrives at once', async () => {
      history.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(row({ sentCount: 3, status: 'sent' }));
      history.create.mockRejectedValue(
        Object.assign(new Error('duplicate'), { code: '23505' }),
      );

      const result = await service.sendCampaign(request, 1, 'key-1');

      expect(result.sentCount).toBe(3);
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it('deletes the devices FCM says are gone and counts the failures', async () => {
      fcm.send.mockResolvedValue(
        ok(2, {
          failed: 1,
          invalidTokens: ['token-3-abcdefgh'],
          firstError: 'UNREGISTERED',
        }),
      );

      const result = await service.sendCampaign(request, 1, null);

      expect(devices.deleteBySubscriptionIds).toHaveBeenCalledWith([
        'token-3-abcdefgh',
      ]);
      expect(history.recordBatch).toHaveBeenCalledWith(
        12,
        { sent: 2, failed: 1, error: 'UNREGISTERED' },
        PushStatus.Partial,
      );
      expect(result.status).toBe(PushStatus.Partial);
    });

    it('fails, recording why, when no Firebase account is stored', async () => {
      fcm.send.mockRejectedValue(new PushUnavailableError('none'));

      const result = await service.sendCampaign(request, 1, null);

      expect(history.recordBatch).toHaveBeenCalledWith(
        12,
        { sent: 0, failed: 3, error: 'PUSH_UNAVAILABLE' },
        PushStatus.Failed,
      );
      expect(result.status).toBe(PushStatus.Failed);
    });

    it('sends one batch and stays sending while devices are left', async () => {
      const many = Array.from({ length: PUSH_BATCH_SIZE + 1 }, (_, i) =>
        device(i + 1),
      );
      devices.findAndroidTokens.mockResolvedValue(many);
      devices.countAndroid.mockResolvedValue(many.length);
      fcm.send.mockResolvedValue(ok(PUSH_BATCH_SIZE));

      const result = await service.sendCampaign(request, 1, null);

      expect(fcm.send.mock.calls[0][0]).toHaveLength(PUSH_BATCH_SIZE);
      expect(history.claimBatch).toHaveBeenCalledWith(12, 0, PUSH_BATCH_SIZE);
      expect(result.status).toBe(PushStatus.Sending);
    });
  });

  describe('sendCampaign to one device or customer', () => {
    it('sends to the registered device and keeps only the start of its token', async () => {
      devices.findAndroidBySubscriptionId.mockResolvedValue({
        mobileDeviceId: 5,
      });
      fcm.send.mockResolvedValue(ok(1));
      const token = 'fcm-token-1234567890';

      await service.sendCampaign(
        {
          target: CampaignTarget.Subscription,
          subscriptionId: token,
          title: 'Hi',
          body: 'There',
        },
        1,
        null,
      );

      expect(fcm.send).toHaveBeenCalledWith([token], expect.anything());
      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({
          target: 'subscription',
          targetValue: maskToken(token),
          totalAudience: 1,
        }),
      );
      expect(JSON.stringify(history.create.mock.calls)).not.toContain(token);
      expect(history.claimBatch).not.toHaveBeenCalled();
    });

    it('refuses a token no device is registered with', async () => {
      devices.findAndroidBySubscriptionId.mockResolvedValue(null);

      await expect(
        service.sendCampaign(
          {
            target: CampaignTarget.Subscription,
            subscriptionId: 'nope',
            title: 'a',
            body: 'b',
          },
          1,
          null,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("sends to all of one customer's devices", async () => {
      devices.countAndroid.mockResolvedValue(2);
      devices.findAndroidTokens.mockResolvedValue([device(1), device(2)]);
      fcm.send.mockResolvedValue(ok(2));

      await service.sendCampaign(
        {
          target: CampaignTarget.Customer,
          customerId: 42,
          title: 'a',
          body: 'b',
        },
        1,
        null,
      );

      expect(devices.countAndroid).toHaveBeenCalledWith(42);
      expect(devices.findAndroidTokens).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 42 }),
      );
    });
  });

  describe('continueCampaign', () => {
    it('sends the next batch from the cursor', async () => {
      history.findById.mockResolvedValue(
        row({ cursor: 300, sentCount: 300, totalAudience: 301 }),
      );
      devices.findAndroidTokens.mockResolvedValue([device(301)]);
      fcm.send.mockResolvedValue(ok(1));

      await service.continueCampaign(12);

      expect(devices.findAndroidTokens).toHaveBeenCalledWith(
        expect.objectContaining({ afterId: 300 }),
      );
      expect(history.recordBatch).toHaveBeenCalledWith(
        12,
        { sent: 1, failed: 0, error: null },
        PushStatus.Sent,
      );
    });

    it('returns a finished send as it is', async () => {
      history.findById.mockResolvedValue(row({ status: 'sent', sentCount: 3 }));

      const result = await service.continueCampaign(12);

      expect(result.status).toBe(PushStatus.Sent);
      expect(fcm.send).not.toHaveBeenCalled();
    });

    it('refuses an unknown send, a lost batch and push turned off', async () => {
      history.findById.mockResolvedValueOnce(null);
      await expect(service.continueCampaign(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      history.findById.mockResolvedValue(row());
      history.claimBatch.mockResolvedValue(null);
      await expect(service.continueCampaign(12)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(fcm.send).not.toHaveBeenCalled();

      settings.getPushSettings.mockResolvedValue({ pushEnabled: false });
      await expect(service.continueCampaign(12)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('order pushes', () => {
    it('are sent after the response, for a signed-in customer only', () => {
      service.notifyOrder(
        { ...order, customerId: null },
        OrderPushEvent.Placed,
      );
      expect(background.run).not.toHaveBeenCalled();

      service.notifyOrder(order, OrderPushEvent.Placed);
      expect(background.run).toHaveBeenCalledWith(
        'Push for order 7',
        expect.any(Function),
      );
    });

    it("open the order and go to the customer's devices", async () => {
      devices.findAndroidTokens.mockResolvedValue([device(1)]);
      fcm.send.mockResolvedValue(ok(1));

      await service.deliverOrderPush(order, OrderPushEvent.Shipped);

      expect(devices.findAndroidTokens).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 42 }),
      );
      expect(fcm.send).toHaveBeenCalledWith(
        ['token-1-abcdefgh'],
        expect.objectContaining({
          title: 'On its way',
          body: 'Your order RS-000007 has been shipped.',
          data: { itemType: '40', itemId: '7' },
          collapseKey: 'order-7',
        }),
      );
      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'order',
          event: 'shipped',
          itemType: 40,
          itemId: 7,
          status: 'sent',
        }),
      );
    });

    it("use the administrator's wording and placeholders", async () => {
      templates.findEventTemplate.mockResolvedValue({
        event: 'placed',
        title: 'Thanks {{customerName}}',
        body: 'Order {{orderNumber}}: {{total}} {{typo}}',
        enabled: true,
      });
      devices.findAndroidTokens.mockResolvedValue([device(1)]);
      fcm.send.mockResolvedValue(ok(1));

      await service.deliverOrderPush(order, OrderPushEvent.Placed);

      expect(fcm.send).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: 'Thanks Jane Doe',
          body: expect.stringMatching(
            /^Order RS-000007: .*150.* \{\{typo\}\}$/,
          ) as string,
        }),
      );
    });

    it('send nothing when push is off, the event is off or there is no device', async () => {
      settings.getPushSettings.mockResolvedValue({ pushEnabled: false });
      await service.deliverOrderPush(order, OrderPushEvent.Placed);

      settings.getPushSettings.mockResolvedValue({ pushEnabled: true });
      templates.findEventTemplate.mockResolvedValue({ enabled: false });
      await service.deliverOrderPush(order, OrderPushEvent.Placed);

      templates.findEventTemplate.mockResolvedValue(null);
      devices.findAndroidTokens.mockResolvedValue([]);
      await service.deliverOrderPush(order, OrderPushEvent.Placed);

      expect(fcm.send).not.toHaveBeenCalled();
      expect(history.create).not.toHaveBeenCalled();
    });

    it('never fail the order: a failed send is recorded, a crash is swallowed', async () => {
      devices.findAndroidTokens.mockResolvedValue([device(1)]);
      fcm.send.mockResolvedValue(
        ok(0, { failed: 1, firstError: 'UNAVAILABLE' }),
      );

      await service.deliverOrderPush(order, OrderPushEvent.Placed);
      expect(history.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'failed',
          failedCount: 1,
          error: 'UNAVAILABLE',
        }),
      );

      fcm.send.mockRejectedValue(new Error('boom'));
      await expect(
        service.deliverOrderPush(order, OrderPushEvent.Placed),
      ).resolves.toBeUndefined();
    });
  });

  describe('audience', () => {
    it("counts all devices, a customer's, or one registered token", async () => {
      devices.countAndroid.mockResolvedValue(9);
      expect(await service.audience({ target: CampaignTarget.All })).toBe(9);
      await service.audience({
        target: CampaignTarget.Customer,
        customerId: 3,
      });
      expect(devices.countAndroid).toHaveBeenLastCalledWith(3);

      devices.findAndroidBySubscriptionId.mockResolvedValue({});
      expect(
        await service.audience({
          target: CampaignTarget.Subscription,
          subscriptionId: 'x',
        }),
      ).toBe(1);
      devices.findAndroidBySubscriptionId.mockResolvedValue(null);
      expect(
        await service.audience({
          target: CampaignTarget.Subscription,
          subscriptionId: 'x',
        }),
      ).toBe(0);
    });
  });

  describe('finalStatus', () => {
    it('is sent, partial or failed by the counts', () => {
      expect(finalStatus(3, 0)).toBe(PushStatus.Sent);
      expect(finalStatus(2, 1)).toBe(PushStatus.Partial);
      expect(finalStatus(0, 3)).toBe(PushStatus.Failed);
    });
  });
});
