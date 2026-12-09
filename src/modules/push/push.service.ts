import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { isUniqueViolation } from '../../database/duplicate-key.js';
import { formatPrice } from '../catalog/price.formatter.js';
import { addressText } from '../directory/stored-address.js';
import { BackgroundWork } from '../email/background-work.js';
import { MobileDeviceRepository } from '../mobile-api/mobile-device.repository.js';
import type { Order } from '../order/schemas/order.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CampaignTarget,
  type PushHistoryQueryDto,
  type PushNotificationDto,
  type PushNotificationPageDto,
  type SendCampaignDto,
} from './dto/push.dto.js';
import {
  FcmService,
  PushUnavailableError,
  type PushPayload,
} from './fcm.service.js';
import { NotificationType, type PushItem } from './notification-type.js';
import {
  DEFAULT_ORDER_MESSAGES,
  type OrderPushEvent,
  renderPush,
} from './order-push.js';
import { PushItemResolver } from './push-item.resolver.js';
import { PushNotificationRepository } from './push-notification.repository.js';
import { PushTemplateRepository } from './push-template.repository.js';
import {
  type PushNotification,
  PushKind,
  PushStatus,
  PushTarget,
} from './schemas/push.schema.js';

/** Devices one request sends to; the rest wait for `continue`. */
export const PUSH_BATCH_SIZE = 300;
const ORDER_TTL_SECONDS = 24 * 60 * 60;
const CAMPAIGN_TTL_SECONDS = 12 * 60 * 60;

export const PUSH_OFF_MESSAGE = 'Push notifications are turned off';
export const CAMPAIGN_INVALID_MESSAGE = 'The push is not valid';

/** The first characters of a token: enough to tell, not enough to use. */
export const maskToken = (token: string): string => `${token.slice(0, 8)}…`;

/** How a finished send went. */
export function finalStatus(sent: number, failed: number): PushStatus {
  if (failed === 0) return PushStatus.Sent;
  return sent === 0 ? PushStatus.Failed : PushStatus.Partial;
}

export function toPushNotificationDto(
  row: PushNotification,
): PushNotificationDto {
  const done = row.sentCount + row.failedCount;
  const status = row.status as PushStatus;
  return {
    pushNotificationId: row.pushNotificationId,
    kind: row.kind as PushKind,
    target: row.target as PushTarget,
    targetValue: row.targetValue,
    event: row.event as OrderPushEvent | null,
    title: row.title,
    body: row.body,
    imageUrl: row.imageUrl,
    itemType: row.itemType,
    itemId: row.itemId,
    status,
    sentCount: row.sentCount,
    failedCount: row.failedCount,
    totalAudience: row.totalAudience,
    remaining:
      status === PushStatus.Sending ? Math.max(0, row.totalAudience - done) : 0,
    error: row.error,
    createdByCustomerId: row.createdByCustomerId,
    createdAt: row.createdAt ?? new Date(0),
  };
}

const dataOf = (item: PushItem): PushPayload['data'] => ({
  itemType: String(item.itemType),
  itemId: item.itemId === null ? '' : String(item.itemId),
});

/** One device a batch sends to. */
interface BatchDevice {
  token: string;
}

/** Sends pushes: campaigns an administrator starts and order updates. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly settings: SettingsService,
    private readonly devices: MobileDeviceRepository,
    private readonly history: PushNotificationRepository,
    private readonly templates: PushTemplateRepository,
    private readonly items: PushItemResolver,
    private readonly fcm: FcmService,
    private readonly background: BackgroundWork,
  ) {}

  /** Whether the store sends push at all. */
  async isEnabled(): Promise<boolean> {
    return (await this.settings.getPushSettings()).pushEnabled;
  }

  /** How many Android devices a campaign to the target would reach. */
  async audience(query: {
    target: CampaignTarget;
    subscriptionId?: string;
    customerId?: number;
  }): Promise<number> {
    if (query.target === CampaignTarget.All) {
      return this.devices.countAndroid();
    }
    if (query.target === CampaignTarget.Customer) {
      return this.devices.countAndroid(query.customerId);
    }
    const device = await this.devices.findAndroidBySubscriptionId(
      query.subscriptionId ?? '',
    );
    return device ? 1 : 0;
  }

  /**
   * Starts a campaign and sends its first batch. A repeat with the same
   * idempotency key returns the first one instead of sending again.
   * @throws ConflictException when push is off.
   * @throws BadRequestException when the message or its item is not valid.
   */
  async sendCampaign(
    request: SendCampaignDto,
    adminCustomerId: number,
    idempotencyKey: string | null,
  ): Promise<PushNotificationDto> {
    await this.requireEnabled();
    if (idempotencyKey) {
      const earlier = await this.history.findByIdempotencyKey(idempotencyKey);
      if (earlier) return toPushNotificationDto(earlier);
    }

    const message = await this.messageOf(request);
    const target = await this.targetOf(request);
    const row = {
      kind: PushKind.Campaign,
      target: target.kind,
      targetValue: target.value,
      event: null,
      ...message,
      status: PushStatus.Sending,
      sentCount: 0,
      failedCount: 0,
      totalAudience: target.audience,
      cursor: 0,
      error: null,
      idempotencyKey,
      createdByCustomerId: adminCustomerId,
    };
    if (target.audience === 0) {
      const skipped = await this.insert({
        ...row,
        status: PushStatus.Skipped,
        error: 'NO_DEVICES',
      });
      return toPushNotificationDto(skipped);
    }

    let created: PushNotification;
    try {
      created = await this.history.create(row);
    } catch (error) {
      // The same key arrived twice at once: the other request sends.
      const earlier =
        idempotencyKey && isUniqueViolation(error)
          ? await this.history.findByIdempotencyKey(idempotencyKey)
          : null;
      if (earlier) return toPushNotificationDto(earlier);
      throw error;
    }
    return toPushNotificationDto(
      await this.sendBatch(created, target.device ? [target.device] : null),
    );
  }

  /**
   * Sends the next batch of a campaign with devices left.
   * @throws NotFoundException when there is no such send.
   * @throws ConflictException when push is off or another request has the batch.
   */
  async continueCampaign(id: number): Promise<PushNotificationDto> {
    const row = await this.history.findById(id);
    if (!row) {
      throw new NotFoundException({
        message: 'Push not found',
        errors: [`There is no push with id ${id}`],
      });
    }
    if ((row.status as PushStatus) !== PushStatus.Sending)
      return toPushNotificationDto(row);
    await this.requireEnabled();
    return toPushNotificationDto(await this.sendBatch(row, null));
  }

  async list(query: PushHistoryQueryDto): Promise<PushNotificationPageDto> {
    const { pageNumber, pageSize, status, kind } = query;
    const page = await this.history.findPage(
      { status, kind },
      { pageNumber, pageSize },
    );
    return {
      items: page.items.map(toPushNotificationDto),
      pageNumber,
      pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, pageSize),
    };
  }

  /**
   * Pushes an order update to the customer's devices, after the response.
   * Never fails the order: a problem is logged and recorded.
   */
  notifyOrder(
    order: Pick<
      Order,
      | 'orderId'
      | 'customOrderNumber'
      | 'customerId'
      | 'orderTotal'
      | 'shippingAddress'
    >,
    event: OrderPushEvent,
  ): void {
    if (order.customerId === null) return;
    this.background.run(`Push for order ${order.orderId}`, () =>
      this.deliverOrderPush(order, event),
    );
  }

  /** The work of `notifyOrder`; public so it can be tested and awaited. */
  async deliverOrderPush(
    order: Pick<
      Order,
      | 'orderId'
      | 'customOrderNumber'
      | 'customerId'
      | 'orderTotal'
      | 'shippingAddress'
    >,
    event: OrderPushEvent,
  ): Promise<void> {
    const customerId = order.customerId;
    if (customerId === null || customerId === undefined) return;
    try {
      if (!(await this.isEnabled())) return;
      const custom = await this.templates.findEventTemplate(event);
      if (custom && !custom.enabled) return;
      const wording = custom ?? DEFAULT_ORDER_MESSAGES[event];
      const values = {
        orderNumber: order.customOrderNumber,
        customerName: addressText(order.shippingAddress).fullName,
        total: formatPrice(order.orderTotal),
      };
      const title = renderPush(wording.title, values);
      const body = renderPush(wording.body, values);
      const devices = await this.devices.findAndroidTokens({
        afterId: 0,
        limit: PUSH_BATCH_SIZE,
        customerId,
      });
      if (devices.length === 0) return;

      const item: PushItem = {
        itemType: NotificationType.Order,
        itemId: order.orderId,
      };
      const result = await this.deliver(
        devices.map((d) => d.subscriptionId),
        {
          title,
          body,
          data: dataOf(item),
          collapseKey: `order-${order.orderId}`,
          ttlSeconds: ORDER_TTL_SECONDS,
        },
      );
      await this.insert({
        kind: PushKind.Order,
        target: PushTarget.Order,
        targetValue: String(customerId),
        event,
        title,
        body,
        imageUrl: null,
        ...item,
        status: finalStatus(result.sent, result.failed),
        sentCount: result.sent,
        failedCount: result.failed,
        totalAudience: devices.length,
        cursor: 0,
        error: result.firstError,
        idempotencyKey: null,
        createdByCustomerId: null,
      });
      this.warnOnFailure(`order ${order.orderId} ${event}`, result);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Push for order ${order.orderId} failed: ${redactCredentials(reason)}`,
      );
    }
  }

  private async sendBatch(
    row: PushNotification,
    preset: BatchDevice[] | null,
  ): Promise<PushNotification> {
    let tokens: string[];
    let more = false;
    let claimed = row;
    if (preset) {
      tokens = preset.map((d) => d.token);
    } else {
      const page = await this.devices.findAndroidTokens({
        afterId: row.cursor,
        limit: PUSH_BATCH_SIZE + 1,
        customerId:
          (row.target as PushTarget) === PushTarget.Customer
            ? Number(row.targetValue)
            : undefined,
      });
      more = page.length > PUSH_BATCH_SIZE;
      const taken = page.slice(0, PUSH_BATCH_SIZE);
      tokens = taken.map((d) => d.subscriptionId);
      const next = taken.at(-1)?.mobileDeviceId ?? row.cursor;
      const won = await this.history.claimBatch(
        row.pushNotificationId,
        row.cursor,
        next,
      );
      if (!won) {
        throw new ConflictException({
          message: 'The next batch is being sent',
          errors: ['Another request is sending this push; check its status'],
        });
      }
      claimed = won;
    }

    const result = await this.deliver(tokens, {
      title: row.title,
      body: row.body,
      imageUrl: row.imageUrl,
      data: dataOf({
        itemType: row.itemType,
        itemId: row.itemId,
      }),
      ttlSeconds: CAMPAIGN_TTL_SECONDS,
    });
    const sent = claimed.sentCount + result.sent;
    const failed = claimed.failedCount + result.failed;
    const unavailable = result.firstError === 'PUSH_UNAVAILABLE';
    const status =
      more && !unavailable ? PushStatus.Sending : finalStatus(sent, failed);
    this.warnOnFailure(`campaign ${row.pushNotificationId}`, result);
    return this.history.recordBatch(
      row.pushNotificationId,
      { sent: result.sent, failed: result.failed, error: result.firstError },
      status,
    );
  }

  /** Sends to the tokens and deletes the dead ones. */
  private async deliver(tokens: string[], payload: PushPayload) {
    try {
      const result = await this.fcm.send(tokens, payload);
      await this.devices.deleteBySubscriptionIds(result.invalidTokens);
      return result;
    } catch (error) {
      if (!(error instanceof PushUnavailableError)) throw error;
      return {
        sent: 0,
        failed: tokens.length,
        invalidTokens: [],
        firstError: 'PUSH_UNAVAILABLE',
      };
    }
  }

  private warnOnFailure(
    what: string,
    result: { failed: number; firstError: string | null },
  ): void {
    if (result.failed > 0) {
      this.logger.warn(
        `Push ${what}: ${result.failed} failed (${result.firstError ?? 'unknown'})`,
      );
    }
  }

  private insert(
    row: Parameters<PushNotificationRepository['create']>[0],
  ): Promise<PushNotification> {
    return this.history.create(row);
  }

  private async requireEnabled(): Promise<void> {
    if (!(await this.isEnabled())) {
      throw new ConflictException({
        message: PUSH_OFF_MESSAGE,
        errors: ['Turn push notifications on in the push settings first'],
      });
    }
  }

  /** The title, body and item of a campaign, from its template and fields. */
  private async messageOf(request: SendCampaignDto): Promise<{
    title: string;
    body: string;
    imageUrl: string | null;
    itemType: NotificationType;
    itemId: number | null;
  }> {
    const template = request.templateId
      ? await this.templates.findById(request.templateId)
      : null;
    if (request.templateId && !template) {
      throw new NotFoundException({
        message: 'Push template not found',
        errors: [`There is no push template with id ${request.templateId}`],
      });
    }
    const title = request.title ?? template?.title;
    const body = request.body ?? template?.body;
    const errors: string[] = [];
    if (!title) errors.push('title is required without a template');
    if (!body) errors.push('body is required without a template');

    const item: PushItem =
      request.itemType !== undefined
        ? { itemType: request.itemType, itemId: request.itemId ?? null }
        : {
            itemType: template?.itemType ?? NotificationType.None,
            itemId: template?.itemId ?? null,
          };
    errors.push(...(await this.items.problems(item)));
    if (errors.length > 0) {
      throw new BadRequestException({
        message: CAMPAIGN_INVALID_MESSAGE,
        errors,
      });
    }
    return {
      title: title as string,
      body: body as string,
      imageUrl:
        request.imageUrl === undefined
          ? (template?.imageUrl ?? null)
          : request.imageUrl,
      ...item,
    };
  }

  /** Who the campaign goes to, with the audience counted. */
  private async targetOf(request: SendCampaignDto): Promise<{
    kind: PushTarget;
    value: string | null;
    audience: number;
    device?: BatchDevice;
  }> {
    if (request.target === CampaignTarget.All) {
      return {
        kind: PushTarget.All,
        value: null,
        audience: await this.devices.countAndroid(),
      };
    }
    if (request.target === CampaignTarget.Customer) {
      return {
        kind: PushTarget.Customer,
        value: String(request.customerId),
        audience: await this.devices.countAndroid(request.customerId),
      };
    }
    const token = request.subscriptionId as string;
    const device = await this.devices.findAndroidBySubscriptionId(token);
    if (!device) {
      throw new BadRequestException({
        message: CAMPAIGN_INVALID_MESSAGE,
        errors: [
          'subscriptionId: no Android device is registered with this token',
        ],
      });
    }
    return {
      kind: PushTarget.Subscription,
      value: maskToken(token),
      audience: 1,
      device: { token },
    };
  }
}
