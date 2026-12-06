import { placedOrder } from '../../../../test/fixtures/order.fixtures.js';
import { sanitizeEmailHtml } from '../../../common/utils/html-sanitizer.js';
import { emailChangedEmail } from '../../customer/email-changed-email.js';
import { passwordRecoveryEmail } from '../../customer/password-recovery-email.js';
import {
  orderActionEmails,
  orderPlacedEmails,
} from '../../order/order-emails.js';
import { OrderAction } from '../../order/order-state.js';
import { PaymentStatus } from '../../payment/payment-status.js';
import { type EmailMessage, EmailTemplate } from '../email-message.js';
import { DEFAULT_TEMPLATES } from './default-templates.js';
import {
  MESSAGE_TEMPLATES,
  STORE_TOKENS,
  storeTokens,
} from './message-tokens.js';
import { templateErrors } from './template-rules.js';
import { composeEmail } from './token-renderer.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };

/** A coded email of each kind, as the store sends it. */
function codedEmails(): EmailMessage[] {
  // Paid, so the shipped email has no pay-on-delivery reminder, which the
  // starter leaves out; with a note, which the store's notification shows.
  const order = placedOrder({
    paymentStatus: PaymentStatus.Paid,
    customerNote: 'Please call first',
  });
  return [
    ...orderPlacedEmails(order, store, 'owner@rs.example'),
    ...[
      OrderAction.Ship,
      OrderAction.Deliver,
      OrderAction.Cancel,
      OrderAction.Return,
    ].flatMap((action) => orderActionEmails(order, action, store)),
    passwordRecoveryEmail(
      {
        customerId: 5,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Doe',
      },
      'https://rs.example/passwordrecovery/confirm?token=abc&x=1',
      store,
      60 * 60 * 1000,
    ),
    emailChangedEmail(
      {
        customerId: 5,
        firstName: 'Jane',
        lastName: 'Doe',
        previousEmail: 'jane@example.com',
      },
      store,
      new Date('2026-12-05T12:30:00Z'),
    ),
  ];
}

describe('DEFAULT_TEMPLATES', () => {
  const emails = codedEmails();

  it('has a coded email of every kind to compare with', () => {
    expect(emails.map((email) => email.template).sort()).toEqual(
      Object.values(EmailTemplate).sort(),
    );
  });

  it.each(emails.map((email) => [email.template, email] as const))(
    '%s words the coded email as it is',
    (template, email) => {
      const content = composeEmail(
        DEFAULT_TEMPLATES[template],
        { ...storeTokens(store), ...email.tokens },
        store,
      );
      expect(content?.subject).toBe(email.subject);
      expect(content?.text).toBe(email.text);
    },
  );

  it.each(emails.map((email) => [email.template, email] as const))(
    '%s: the coded email has a value for every token the template offers',
    (template, email) => {
      const offered = MESSAGE_TEMPLATES[template].tokens
        .map((spec) => spec.name)
        .filter((name) => !STORE_TOKENS.some((spec) => spec.name === name));
      expect(Object.keys(email.tokens ?? {}).sort()).toEqual(offered.sort());
    },
  );

  it.each(Object.values(EmailTemplate))(
    '%s is valid and saved as it is',
    (template) => {
      const { subject, body } = DEFAULT_TEMPLATES[template];
      expect(sanitizeEmailHtml(body)).toBe(body);
      expect(templateErrors(template, subject, body)).toEqual([]);
    },
  );
});
