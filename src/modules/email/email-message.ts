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

/** An email to queue. */
export interface EmailMessage extends EmailContent {
  template: EmailTemplate;
  to: string;
  toName: string | null;
  /** The order it is about, if any, for the admin list. */
  orderId: number | null;
  /** The customer it is for, if any. */
  customerId: number | null;
}

/** Who the store is, as emails show it. */
export interface StoreIdentity {
  name: string;
  /** Website base URL without a trailing slash, or null. */
  websiteUrl: string | null;
}
