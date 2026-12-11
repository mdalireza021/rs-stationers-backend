import { emailTable } from '../email-layout.js';
import {
  EmailTemplate,
  type MessageTokens,
  type StoreIdentity,
  type TokenValue,
} from '../email-message.js';

/** A value a message template may show, as `%<name>%`. */
export interface TokenSpec {
  /** E.g. `Order.OrderNumber`, written `%Order.OrderNumber%`. */
  name: string;
  description: string;
  /** What the preview shows for it. */
  example: TokenValue;
  /**
   * A secret, such as the password recovery link: only for the body. The
   * outbox keeps the subject of an email that holds a secret, never the body.
   */
  secret?: boolean;
  /** The body must show it, e.g. the recovery link of a recovery email. */
  required?: boolean;
}

/** Whether the token is HTML (a table), shown only in the body. */
export const isHtmlToken = (spec: TokenSpec): boolean =>
  typeof spec.example !== 'string';

/** Whether a template may show the token only in its body. */
export const isBodyOnly = (spec: TokenSpec): boolean =>
  spec.secret === true || isHtmlToken(spec);

/** Tokens every template may show. The outbox fills them in. */
export const STORE_TOKENS: readonly TokenSpec[] = [
  {
    name: 'Store.Name',
    description: 'The store name (APP_NAME).',
    example: 'Rs Stationers',
  },
  {
    name: 'Store.URL',
    description: 'The website (WEBSITE_URL); empty when not set.',
    example: 'https://rsstationers.com',
  },
];

/** The store tokens' values. */
export const storeTokens = (store: StoreIdentity): MessageTokens => ({
  'Store.Name': store.name,
  'Store.URL': store.websiteUrl ?? '',
});

const SAMPLE_ADDRESS =
  'Jane Doe, House 12, Road 5, Mirpur 10, Mirpur, Dhaka 1216, +8801712345678';

/** Tokens of every order email; `orderTokens` (order-emails.ts) fills them in. */
export const ORDER_TOKENS: readonly TokenSpec[] = [
  {
    name: 'Order.OrderNumber',
    description: 'The order number customers see.',
    example: 'RS-000123',
  },
  {
    name: 'Order.CustomerFirstName',
    description: 'The first name of the billing address.',
    example: 'Jane',
  },
  {
    name: 'Order.CustomerFullName',
    description: 'The full name of the billing address.',
    example: 'Jane Doe',
  },
  {
    name: 'Order.CustomerEmail',
    description:
      "The customer's email: the account's, else the order's; empty when there is none.",
    example: 'jane@example.com',
  },
  {
    name: 'Order.CustomerPhone',
    description: 'The phone of the billing address.',
    example: '+8801712345678',
  },
  {
    name: 'Order.PaymentMethod',
    description: 'How the customer pays.',
    example: 'Cash on delivery',
  },
  {
    name: 'Order.PaymentStatus',
    description: 'Pending, Paid or Voided.',
    example: 'Pending',
  },
  {
    name: 'Order.ShippingMethod',
    description: 'How the order is delivered.',
    example: 'Standard delivery',
  },
  {
    name: 'Order.ShippingAddress',
    description: 'The delivery address on one line.',
    example: SAMPLE_ADDRESS,
  },
  {
    name: 'Order.BillingAddress',
    description: 'The billing address on one line.',
    example: SAMPLE_ADDRESS,
  },
  {
    name: 'Order.OrderTotal',
    description: 'The order total, e.g. `tk 3,320.00`.',
    example: 'tk 3,320.00',
  },
  {
    name: 'Order.CustomerNote',
    description: "The customer's note to the store; empty when none.",
    example: 'Please call before delivery.',
  },
  {
    name: 'Order.Products',
    description:
      'A table of the items, the subtotal, discounts if any, shipping, fees and the total. Body only.',
    example: {
      html: emailTable(
        [
          ['2 × Gel pen (Colour: Blue)', 'tk 120.00'],
          ['1 × A4 notebook', 'tk 3,140.00'],
          ['Subtotal', 'tk 3,260.00'],
          ['Shipping (Standard delivery)', 'tk 60.00'],
        ],
        [['Total', 'tk 3,320.00']],
      ),
    },
  },
];

/** Tokens of the password recovery email. */
export const PASSWORD_RECOVERY_TOKENS: readonly TokenSpec[] = [
  {
    name: 'Customer.FirstName',
    description: "The customer's first name; empty when not set.",
    example: 'Jane',
  },
  {
    name: 'Customer.FullName',
    description: "The customer's name; empty when not set.",
    example: 'Jane Doe',
  },
  {
    name: 'Customer.Email',
    description: 'The email the account signs in with.',
    example: 'jane@example.com',
  },
  {
    name: 'Customer.PasswordRecoveryURL',
    description:
      'The link that sets a new password. The body must show it; the subject may not.',
    example: 'https://rsstationers.com/password-recovery?token=example',
    secret: true,
    required: true,
  },
  {
    name: 'Customer.PasswordRecoveryValidMinutes',
    description: 'How many minutes the link works.',
    example: '60',
  },
];

/** Tokens of the notice sent when the sign-in email changes. */
export const EMAIL_CHANGED_TOKENS: readonly TokenSpec[] = [
  {
    name: 'Customer.FirstName',
    description: "The customer's first name; empty when not set.",
    example: 'Jane',
  },
  {
    name: 'Customer.FullName',
    description: "The customer's name; empty when not set.",
    example: 'Jane Doe',
  },
  {
    name: 'Customer.PreviousEmail',
    description: 'The address the notice goes to: the one used before.',
    example: 'jane@example.com',
  },
  {
    name: 'Customer.EmailChangedAt',
    description: 'When the email changed, in Dhaka time.',
    example: '5 December 2026 at 18:00',
  },
];

/** What an email is, for the admin list. */
export interface MessageTemplateInfo {
  description: string;
  /** The tokens it may show, the store's first. */
  tokens: readonly TokenSpec[];
}

const orderEmail = (description: string): MessageTemplateInfo => ({
  description,
  tokens: [...STORE_TOKENS, ...ORDER_TOKENS],
});

/** Every email the store sends, and the tokens its template may show. */
export const MESSAGE_TEMPLATES: Readonly<
  Record<EmailTemplate, MessageTemplateInfo>
> = {
  [EmailTemplate.OrderPlacedCustomer]: orderEmail(
    'Sent to the customer when they place an order.',
  ),
  [EmailTemplate.OrderPlacedStoreOwner]: orderEmail(
    'Sent to the store (STORE_OWNER_EMAIL) when an order is placed.',
  ),
  [EmailTemplate.OrderShipped]: orderEmail(
    'Sent to the customer when their order ships.',
  ),
  [EmailTemplate.OrderDelivered]: orderEmail(
    'Sent to the customer when their order is delivered.',
  ),
  [EmailTemplate.OrderCancelled]: orderEmail(
    'Sent to the customer when their order is cancelled.',
  ),
  [EmailTemplate.OrderReturned]: orderEmail(
    'Sent to the customer when their order was refused on delivery and came back.',
  ),
  [EmailTemplate.PasswordRecovery]: {
    description:
      'Sent with the link that sets a new password. Its body is never stored.',
    tokens: [...STORE_TOKENS, ...PASSWORD_RECOVERY_TOKENS],
  },
  [EmailTemplate.EmailChanged]: {
    description:
      "Sent to the old address when a customer's sign-in email changes.",
    tokens: [...STORE_TOKENS, ...EMAIL_CHANGED_TOKENS],
  },
};

/** The tokens of a template with their examples, for the preview. */
export function sampleTokens(
  template: EmailTemplate,
  store: StoreIdentity,
): MessageTokens {
  return {
    ...Object.fromEntries(
      MESSAGE_TEMPLATES[template].tokens.map((spec) => [
        spec.name,
        spec.example,
      ]),
    ),
    ...storeTokens(store),
  };
}
