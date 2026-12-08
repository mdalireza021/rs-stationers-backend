/** What an email is about, named as nopCommerce's message templates. */
export enum EmailTemplate {
  OrderPlacedCustomer = 'OrderPlaced.CustomerNotification',
  OrderPlacedStoreOwner = 'OrderPlaced.StoreOwnerNotification',
  OrderShipped = 'ShipmentSent.CustomerNotification',
  OrderDelivered = 'ShipmentDelivered.CustomerNotification',
  OrderCancelled = 'OrderCancelled.CustomerNotification',
  OrderReturned = 'OrderReturned.CustomerNotification',
  PasswordRecovery = 'Customer.PasswordRecovery',
  EmailChanged = 'Customer.EmailChangedNotification',
}

/** An email's content, in HTML and plain text. */
export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/**
 * A value a message template can show, as `%Order.OrderNumber%`: plain text
 * (escaped where it goes), or HTML this API wrote, such as the items table.
 */
export type TokenValue = string | { readonly html: string };

/** Token values by name, without the `%`: `{ 'Order.OrderNumber': 'RS-000007' }`. */
export type MessageTokens = Readonly<Record<string, TokenValue>>;

/** An email to queue. */
export interface EmailMessage extends EmailContent {
  template: EmailTemplate;
  to: string;
  toName: string | null;
  /** The order it is about, if any, for the admin list. */
  orderId: number | null;
  /** The customer it is for, if any. */
  customerId: number | null;
  /**
   * What a message template saved for `template` can show. The subject,
   * html and text above are the coded email, sent when there is no active
   * template. The outbox drops the tokens once it has composed the email.
   */
  tokens?: MessageTokens;
}

/** Who the store is, as emails show it. */
export interface StoreIdentity {
  name: string;
  /** Website base URL without a trailing slash, or null. */
  websiteUrl: string | null;
}
