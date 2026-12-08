import { sanitizeEmailHtml } from '../../../common/utils/html-sanitizer.js';
import { buttonHtml, headingHtml, paragraphHtml } from '../email-layout.js';
import { EmailTemplate } from '../email-message.js';
import type { TemplateText } from './token-renderer.js';

const PRODUCTS = '%Order.Products%';

/** A starter body: the parts on their own lines, sanitized as saving would. */
const body = (...parts: string[]): string =>
  sanitizeEmailHtml(parts.join('\n'));

/**
 * Starters for the message templates: the coded emails written with
 * tokens. An administrator edits one and saves it to change an email; until
 * then the coded email is sent. A test keeps them in step with the coded
 * emails.
 *
 * The coded emails add a sentence in some cases, which the starters leave
 * out: the shipped email's reminder to have the total ready when the order
 * is unpaid.
 */
export const DEFAULT_TEMPLATES: Readonly<Record<EmailTemplate, TemplateText>> =
  {
    [EmailTemplate.OrderPlacedCustomer]: {
      subject: 'Order %Order.OrderNumber% received',
      body: body(
        headingHtml('Thank you for your order'),
        paragraphHtml(
          'Hi %Order.CustomerFirstName%, we have received your order %Order.OrderNumber%. We will let you know when it ships.',
        ),
        paragraphHtml(
          'Payment: %Order.PaymentMethod%. Delivery by %Order.ShippingMethod% to %Order.ShippingAddress%.',
        ),
        PRODUCTS,
      ),
    },
    [EmailTemplate.OrderPlacedStoreOwner]: {
      subject: 'New order %Order.OrderNumber%',
      body: body(
        headingHtml('New order %Order.OrderNumber%'),
        paragraphHtml(
          '%Order.CustomerFullName% (%Order.CustomerEmail%, %Order.CustomerPhone%) ordered for %Order.OrderTotal%, paying by %Order.PaymentMethod%.',
        ),
        paragraphHtml(
          'Delivery by %Order.ShippingMethod% to %Order.ShippingAddress%.',
        ),
        paragraphHtml("Customer's note: %Order.CustomerNote%"),
        PRODUCTS,
      ),
    },
    [EmailTemplate.OrderShipped]: {
      subject: 'Order %Order.OrderNumber% has shipped',
      body: body(
        headingHtml('Your order is on its way'),
        paragraphHtml(
          'Hi %Order.CustomerFirstName%, your order %Order.OrderNumber% has shipped by %Order.ShippingMethod% to %Order.ShippingAddress%.',
        ),
        PRODUCTS,
      ),
    },
    [EmailTemplate.OrderDelivered]: {
      subject: 'Order %Order.OrderNumber% has been delivered',
      body: body(
        headingHtml('Your order has been delivered'),
        paragraphHtml(
          'Hi %Order.CustomerFirstName%, your order %Order.OrderNumber% has been delivered. Thank you for shopping with %Store.Name%.',
        ),
        PRODUCTS,
      ),
    },
    [EmailTemplate.OrderCancelled]: {
      subject: 'Order %Order.OrderNumber% has been cancelled',
      body: body(
        headingHtml('Your order has been cancelled'),
        paragraphHtml(
          'Hi %Order.CustomerFirstName%, your order %Order.OrderNumber% has been cancelled.',
        ),
        paragraphHtml('If you did not expect this, please contact us.'),
        PRODUCTS,
      ),
    },
    [EmailTemplate.OrderReturned]: {
      subject: 'Order %Order.OrderNumber% came back to us',
      body: body(
        headingHtml('Your order came back to us'),
        paragraphHtml(
          'Hi %Order.CustomerFirstName%, your order %Order.OrderNumber% was not accepted on delivery, so it came back to us and has been cancelled. You owe nothing for it.',
        ),
        paragraphHtml(
          'If this is a mistake, please contact us or place the order again.',
        ),
        PRODUCTS,
      ),
    },
    [EmailTemplate.PasswordRecovery]: {
      subject: 'Reset your %Store.Name% password',
      body: body(
        headingHtml('Reset your password'),
        paragraphHtml(
          'Hi %Customer.FirstName%, we received a request to reset the password of your %Store.Name% account (%Customer.Email%).',
        ),
        paragraphHtml(
          'Choose a new password with the link below. It works once, within %Customer.PasswordRecoveryValidMinutes% minutes, and signs you out everywhere else.',
        ),
        buttonHtml('Reset password', '%Customer.PasswordRecoveryURL%'),
        paragraphHtml(
          'If you did not ask for this, ignore this email: your password stays the same.',
        ),
      ),
    },
    [EmailTemplate.EmailChanged]: {
      subject: 'Your %Store.Name% sign-in email was changed',
      body: body(
        headingHtml('Your sign-in email was changed'),
        paragraphHtml(
          'Hi %Customer.FirstName%, the email you sign in to your %Store.Name% account with was changed from %Customer.PreviousEmail% on %Customer.EmailChangedAt% (Dhaka time).',
        ),
        paragraphHtml(
          'From now on, signing in and emails about your orders use the new address.',
        ),
        paragraphHtml(
          'If you did not make this change, contact the store right away.',
        ),
      ),
    },
  };
