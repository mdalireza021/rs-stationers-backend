import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sanitizeEmailHtml } from '../../common/utils/html-sanitizer.js';
import type {
  AdminMessageTemplateDto,
  AdminMessageTemplateSummaryDto,
  MessageTemplateFormDto,
  MessageTemplatePreviewDto,
  MessageTemplatePreviewFormDto,
  MessageTokenDto,
} from './dto/admin-message-template.dto.js';
import { EmailTemplate } from './email-message.js';
import { EmailOutbox } from './email-outbox.service.js';
import { MessageTemplateRepository } from './message-template.repository.js';
import type { MessageTemplateRecord } from './schemas/message-template.schema.js';
import { DEFAULT_TEMPLATES } from './templates/default-templates.js';
import {
  isBodyOnly,
  MESSAGE_TEMPLATES,
  sampleTokens,
  type TokenSpec,
} from './templates/message-tokens.js';
import { templateErrors } from './templates/template-rules.js';
import {
  composeEmail,
  plainText,
  type TemplateText,
  tokenText,
} from './templates/token-renderer.js';

export const TEMPLATE_INVALID_MESSAGE = 'The message template is not valid';

const NAMES = new Set<string>(Object.values(EmailTemplate));
const MAX_ECHOED_NAME_LENGTH = 100;

const isEmailTemplate = (name: string): name is EmailTemplate =>
  NAMES.has(name);

const toTokenDto = (spec: TokenSpec): MessageTokenDto => ({
  token: tokenText(spec.name),
  description: spec.description,
  example: plainText(spec.example),
  bodyOnly: isBodyOnly(spec),
  required: spec.required === true,
});

/** The admin side of message templates: list, edit, revert, preview. */
@Injectable()
export class MessageTemplateAdminService {
  constructor(
    private readonly templates: MessageTemplateRepository,
    private readonly outbox: EmailOutbox,
  ) {}

  /** Every email the store sends, with whether a template words it. */
  async list(): Promise<AdminMessageTemplateSummaryDto[]> {
    const saved = new Map(
      (await this.templates.findAll()).map((t) => [t.name, t]),
    );
    return Object.values(EmailTemplate).map((name) => {
      const template = saved.get(name);
      return {
        name,
        description: MESSAGE_TEMPLATES[name].description,
        customized: template !== undefined,
        isActive: template?.isActive ?? false,
        subject: template?.subject ?? DEFAULT_TEMPLATES[name].subject,
        updatedAt: template?.updatedAt ?? null,
      };
    });
  }

  /** @throws NotFoundException for a name that is no email of the store. */
  async get(name: string): Promise<AdminMessageTemplateDto> {
    const template = this.emailOf(name);
    return this.toDto(template, await this.templates.findByName(template));
  }

  /**
   * Saves the email's template, sanitized.
   * @throws BadRequestException when it uses a token the email does not
   *   have, a body-only token in the subject, or leaves out a required one.
   */
  async save(
    name: string,
    form: MessageTemplateFormDto,
  ): Promise<AdminMessageTemplateDto> {
    const template = this.emailOf(name);
    const checked = this.checked(template, form);
    const saved = await this.templates.save(template, {
      ...checked,
      isActive: form.isActive ?? true,
    });
    return this.toDto(template, saved);
  }

  /** Deletes the email's template, so the coded email is sent again. */
  async revert(name: string): Promise<AdminMessageTemplateDto> {
    const template = this.emailOf(name);
    await this.templates.delete(template);
    return this.toDto(template, null);
  }

  /**
   * The email a template would make, with the tokens' examples and the
   * store's name. Saves nothing.
   */
  preview(
    name: string,
    form: MessageTemplatePreviewFormDto,
  ): MessageTemplatePreviewDto {
    const template = this.emailOf(name);
    const checked = this.checked(template, form);
    const content = composeEmail(
      checked,
      sampleTokens(template, this.outbox.store),
      this.outbox.store,
    );
    if (!content) {
      throw new BadRequestException({
        message: TEMPLATE_INVALID_MESSAGE,
        errors: ['The template makes an empty email'],
      });
    }
    return content;
  }

  private emailOf(name: string): EmailTemplate {
    if (isEmailTemplate(name)) return name;
    throw new NotFoundException({
      message: 'Message template not found',
      errors: [
        name.length > MAX_ECHOED_NAME_LENGTH
          ? 'The store sends no such email'
          : `The store sends no email named ${name}`,
      ],
    });
  }

  /** The form with its body sanitized. @throws BadRequestException */
  private checked(template: EmailTemplate, form: TemplateText): TemplateText {
    const body = sanitizeEmailHtml(form.body);
    const errors = templateErrors(template, form.subject, body);
    if (errors.length > 0) {
      throw new BadRequestException({
        message: TEMPLATE_INVALID_MESSAGE,
        errors,
      });
    }
    return { subject: form.subject, body };
  }

  private toDto(
    name: EmailTemplate,
    saved: MessageTemplateRecord | null,
  ): AdminMessageTemplateDto {
    const info = MESSAGE_TEMPLATES[name];
    return {
      name,
      description: info.description,
      template: saved
        ? {
            subject: saved.subject,
            body: saved.body,
            isActive: saved.isActive,
            updatedAt: saved.updatedAt ?? null,
          }
        : null,
      default: { ...DEFAULT_TEMPLATES[name] },
      tokens: info.tokens.map(toTokenDto),
    };
  }
}
