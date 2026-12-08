import { renderEmail } from '../email/email-layout.js';
import {
  type EmailMessage,
  EmailTemplate,
  type StoreIdentity,
} from '../email/email-message.js';
import type { PasswordRecoveryCustomer } from './customer.repository.js';

/** The customer to email: one with an email address. */
export type PasswordRecoveryRecipient = PasswordRecoveryCustomer & {
  email: string;
};

/**
 * The email with the link that sets a new password, as nopCommerce's
 * `Customer.PasswordRecovery` message. The link holds the only copy of the
 * token: the database keeps its hash.
 */
export function passwordRecoveryEmail(
  customer: PasswordRecoveryRecipient,
  link: string,
  store: StoreIdentity,
  validForMs: number,
): EmailMessage {
  const name = [customer.firstName, customer.lastName]
    .filter(Boolean)
    .join(' ');
  const greeting = customer.firstName ? `Hi ${customer.firstName}` : 'Hi';
  const minutes = Math.round(validForMs / 60_000);
  return {
    template: EmailTemplate.PasswordRecovery,
    to: customer.email,
    toName: name || null,
    ...renderEmail(store, `Reset your ${store.name} password`, {
      heading: 'Reset your password',
      paragraphs: [
        `${greeting}, we received a request to reset the password of your ${store.name} account (${customer.email}).`,
        `Choose a new password with the link below. It works once, within ${minutes} minutes, and signs you out everywhere else.`,
      ],
      action: { label: 'Reset password', url: link },
      closing: [
        'If you did not ask for this, ignore this email: your password stays the same.',
      ],
    }),
    orderId: null,
    customerId: customer.customerId,
    tokens: {
      'Customer.FirstName': customer.firstName ?? '',
      'Customer.FullName': name,
      'Customer.Email': customer.email,
      'Customer.PasswordRecoveryURL': link,
      'Customer.PasswordRecoveryValidMinutes': String(minutes),
    },
  };
}
