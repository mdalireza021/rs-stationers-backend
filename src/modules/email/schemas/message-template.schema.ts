import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { messageTemplates } from '../../../database/schema/email.js';

/** An email template an administrator edited (a row of `message_templates`). */
export type MessageTemplateRecord = WithOptionalTimestamps<
  typeof messageTemplates.$inferSelect
>;
