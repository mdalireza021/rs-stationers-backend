import { renderEmail } from '../email/email-layout.js';
import {
  type EmailMessage,
  EmailTemplate,
  type StoreIdentity,
} from '../email/email-message.js';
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
  return {
    template: EmailTemplate.EmailChanged,
    to: customer.previousEmail,
    toName: name || null,
    ...renderEmail(store, `Your ${store.name} sign-in email was changed`, {
      heading: 'Your sign-in email was changed',
      paragraphs: [
        `${greeting}, the email you sign in to your ${store.name} account with was changed from ${customer.previousEmail} on ${DHAKA_TIME.format(changedAt)} (Dhaka time).`,
        'From now on, signing in and emails about your orders use the new address.',
      ],
      closing: [
        'If you did not make this change, contact the store right away.',
      ],
    }),
    orderId: null,
    customerId: customer.customerId,
  };
}
