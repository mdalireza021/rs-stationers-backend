import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PushEventTemplateDto,
  PushEventTemplateFormDto,
  PushTemplateDto,
  PushTemplateFormDto,
} from './dto/push.dto.js';
import { NotificationType } from './notification-type.js';
import {
  DEFAULT_ORDER_MESSAGES,
  isOrderPushEvent,
  ORDER_PUSH_EVENTS,
  type OrderPushEvent,
} from './order-push.js';
import { PushItemResolver } from './push-item.resolver.js';
import {
  type PushTemplateInput,
  PushTemplateRepository,
} from './push-template.repository.js';
import type { PushEventTemplate, PushTemplate } from './schemas/push.schema.js';

export const TEMPLATE_INVALID_MESSAGE = 'The push template is not valid';

const notFound = (templateId: number): NotFoundException =>
  new NotFoundException({
    message: 'Push template not found',
    errors: [`There is no push template with id ${templateId}`],
  });

export const toPushTemplateDto = (template: PushTemplate): PushTemplateDto => ({
  templateId: template.templateId,
  name: template.name,
  title: template.title,
  body: template.body,
  imageUrl: template.imageUrl ?? null,
  itemType: template.itemType,
  itemId: template.itemId ?? null,
  updatedAt: template.updatedAt ?? null,
});

export function toEventTemplateDto(
  event: OrderPushEvent,
  saved: PushEventTemplate | null | undefined,
): PushEventTemplateDto {
  const wording = saved ?? DEFAULT_ORDER_MESSAGES[event];
  return {
    event,
    title: wording.title,
    body: wording.body,
    enabled: saved?.enabled ?? true,
    customized: Boolean(saved),
    itemType: NotificationType.Order,
  };
}

/** Campaign templates and the wording of order pushes, for administrators. */
@Injectable()
export class PushTemplateAdminService {
  constructor(
    private readonly templates: PushTemplateRepository,
    private readonly items: PushItemResolver,
  ) {}

  async list(): Promise<PushTemplateDto[]> {
    return (await this.templates.findAll()).map(toPushTemplateDto);
  }

  /** @throws NotFoundException when there is no such template. */
  async get(templateId: number): Promise<PushTemplateDto> {
    const template = await this.templates.findById(templateId);
    if (!template) throw notFound(templateId);
    return toPushTemplateDto(template);
  }

  /** @throws BadRequestException when the item does not fit or exist. */
  async create(form: PushTemplateFormDto): Promise<PushTemplateDto> {
    const input = await this.checked(form);
    return toPushTemplateDto(await this.templates.create(input));
  }

  /**
   * @throws NotFoundException when there is no such template.
   * @throws BadRequestException when the item does not fit or exist.
   */
  async update(
    templateId: number,
    form: PushTemplateFormDto,
  ): Promise<PushTemplateDto> {
    const input = await this.checked(form);
    const saved = await this.templates.replace(templateId, input);
    if (!saved) throw notFound(templateId);
    return toPushTemplateDto(saved);
  }

  /** @throws NotFoundException when there is no such template. */
  async delete(templateId: number): Promise<void> {
    if (!(await this.templates.delete(templateId))) throw notFound(templateId);
  }

  /** Every order event with its wording: the saved one, else the default. */
  async listEvents(): Promise<PushEventTemplateDto[]> {
    const saved = new Map(
      (await this.templates.findEventTemplates()).map((t) => [t.event, t]),
    );
    return ORDER_PUSH_EVENTS.map((event) =>
      toEventTemplateDto(event, saved.get(event)),
    );
  }

  /** @throws NotFoundException when the event does not exist. */
  async updateEvent(
    event: string,
    form: PushEventTemplateFormDto,
  ): Promise<PushEventTemplateDto> {
    const known = this.knownEvent(event);
    const saved = await this.templates.saveEventTemplate({
      event: known,
      title: form.title,
      body: form.body,
      enabled: form.enabled,
    });
    return toEventTemplateDto(known, saved);
  }

  /** Back to the default wording. @throws NotFoundException for no such event. */
  async resetEvent(event: string): Promise<PushEventTemplateDto> {
    const known = this.knownEvent(event);
    await this.templates.deleteEventTemplate(known);
    return toEventTemplateDto(known, null);
  }

  private knownEvent(event: string): OrderPushEvent {
    if (!isOrderPushEvent(event)) {
      throw new NotFoundException({
        message: 'Order push not found',
        errors: [`There is no order push "${event}"`],
      });
    }
    return event;
  }

  private async checked(form: PushTemplateFormDto): Promise<PushTemplateInput> {
    const input: PushTemplateInput = {
      name: form.name,
      title: form.title,
      body: form.body,
      imageUrl: form.imageUrl ?? null,
      itemType: form.itemType ?? NotificationType.None,
      itemId: form.itemId ?? null,
    };
    const errors = await this.items.problems({
      itemType: input.itemType,
      itemId: input.itemId,
    });
    if (errors.length > 0) {
      throw new BadRequestException({
        message: TEMPLATE_INVALID_MESSAGE,
        errors,
      });
    }
    return input;
  }
}
