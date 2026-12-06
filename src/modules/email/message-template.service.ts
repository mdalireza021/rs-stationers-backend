import { Injectable, Logger } from '@nestjs/common';
import { redactCredentials } from '../../common/utils/redact.util.js';
import type {
  EmailMessage,
  EmailTemplate,
  StoreIdentity,
} from './email-message.js';
import {
  type ActiveMessageTemplate,
  MessageTemplateRepository,
} from './message-template.repository.js';
import { storeTokens } from './templates/message-tokens.js';
import { composeEmail } from './templates/token-renderer.js';

const reasonOf = (error: unknown): string =>
  redactCredentials(error instanceof Error ? error.message : String(error));

/**
 * Words emails as the store's message templates say. The outbox runs every
 * email through it before saving it.
 */
@Injectable()
export class MessageTemplateService {
  private readonly logger = new Logger(MessageTemplateService.name);

  constructor(private readonly templates: MessageTemplateRepository) {}

  /**
   * The messages, each worded by the active template of its email, without
   * their tokens. A message keeps its coded content when its email has no
   * active template or the message has no tokens. Never fails: when the
   * templates cannot be read, or one cannot be filled in, the coded content
   * is used and the problem logged, so a template never stops an email.
   */
  async compose(
    messages: readonly EmailMessage[],
    store: StoreIdentity,
  ): Promise<EmailMessage[]> {
    const active = await this.activeTemplates(messages);
    return messages.map(({ tokens, ...message }) => {
      const template = active.get(message.template);
      if (!template || !tokens) return message;
      try {
        const content = composeEmail(
          template,
          { ...storeTokens(store), ...tokens },
          store,
        );
        return content ? { ...message, ...content } : message;
      } catch (error) {
        this.logger.error(
          `Could not fill in the ${message.template} template; sending the coded email: ${reasonOf(error)}`,
        );
        return message;
      }
    });
  }

  private async activeTemplates(
    messages: readonly EmailMessage[],
  ): Promise<Map<EmailTemplate, ActiveMessageTemplate>> {
    const names = [
      ...new Set(
        messages.filter((m) => m.tokens).map((message) => message.template),
      ),
    ];
    if (names.length === 0) return new Map();
    try {
      const found = await this.templates.findActive(names);
      return new Map(found.map((template) => [template.name, template]));
    } catch (error) {
      this.logger.warn(
        `Could not read the message templates; sending the coded emails: ${reasonOf(error)}`,
      );
      return new Map();
    }
  }
}
