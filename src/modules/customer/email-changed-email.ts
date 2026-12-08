import type { Logger } from '@nestjs/common';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { renderEmail } from '../email/email-layout.js';
import {
  type EmailMessage,
  EmailTemplate,
  type StoreIdentity,
} from '../email/email-message.js';
import type { EmailOutbox } from '../email/email-outbox.service.js';
import type { Customer } from './schemas/customer.schema.js';

/** Whom the notice goes to: the customer, at the address they had before. */
export type EmailChangedRecipient = Pick<
  Customer,
  'customerId' | 'firstName' | 'lastName'
> & { previousEmail: string };

const DHAKA_TIME = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Dhaka',
});

/**
 * The notice sent to the old address when a customer changes the email they
 * sign in with, so an owner who did not make the change hears of it. It
 * holds no link and does not name the new address, which the old one may
 * no longer belong to.
 */
export function emailChangedEmail(
  customer: EmailChangedRecipient,
  store: StoreIdentity,
  changedAt: Date,
): EmailMessage {
  const name = [customer.firstName, customer.lastName]
    .filter(Boolean)
    .join(' ');
  const greeting = customer.firstName ? `Hi ${customer.firstName}` : 'Hi';
  const changedAtText = DHAKA_TIME.format(changedAt);
  return {
    template: EmailTemplate.EmailChanged,
    to: customer.previousEmail,
    toName: name || null,
    ...renderEmail(store, `Your ${store.name} sign-in email was changed`, {
      heading: 'Your sign-in email was changed',
      paragraphs: [
        `${greeting}, the email you sign in to your ${store.name} account with was changed from ${customer.previousEmail} on ${changedAtText} (Dhaka time).`,
        'From now on, signing in and emails about your orders use the new address.',
      ],
      closing: [
        'If you did not make this change, contact the store right away.',
      ],
    }),
    orderId: null,
    customerId: customer.customerId,
    tokens: {
      'Customer.FirstName': customer.firstName ?? '',
      'Customer.FullName': name,
      'Customer.PreviousEmail': customer.previousEmail,
      'Customer.EmailChangedAt': changedAtText,
    },
  };
}

/**
 * Queues the notice to the old address after the sign-in email changed,
 * whoever changed it. Best effort: the change is saved, so a failure to
 * queue the notice is only logged.
 */
export async function queueEmailChangedNotice(
  outbox: EmailOutbox,
  logger: Logger,
  customer: EmailChangedRecipient,
  now: Date,
): Promise<void> {
  try {
    await outbox.queue([emailChangedEmail(customer, outbox.store, now)], now);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    logger.warn(
      `Could not queue the email-changed notice for customer ${customer.customerId}: ${redactCredentials(reason)}`,
    );
  }
}
