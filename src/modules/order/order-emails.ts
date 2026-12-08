import { addressText } from '../directory/stored-address.js';
import { formatPrice } from '../catalog/price.formatter.js';
import {
  type EmailBody,
  type EmailRow,
  emailTable,
  renderEmail,
} from '../email/email-layout.js';
import {
  type EmailMessage,
  EmailTemplate,
  type MessageTokens,
  type StoreIdentity,
} from '../email/email-message.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { OrderAction } from './order-state.js';
import type { Order, OrderAddress } from './schemas/order.schema.js';

/** What order emails show. A saved order and one about to be saved both fit. */
export type EmailedOrder = Pick<
  Order,
  | 'orderId'
  | 'customOrderNumber'
  | 'customerId'
  | 'customerEmail'
  | 'paymentStatus'
  | 'paymentMethodName'
  | 'shippingMethodName'
  | 'shippingAddress'
  | 'billingAddress'
  | 'items'
  | 'orderSubtotal'
  | 'orderSubTotalDiscount'
  | 'orderShipping'
  | 'paymentMethodAdditionalFee'
  | 'orderDiscount'
  | 'orderTotal'
  | 'customerNote'
>;

const fullName = (address: OrderAddress): string =>
  addressText(address).fullName;

/** One line, e.g. `Jane Doe, House 12, Road 5, Mirpur 10, Mirpur, Dhaka 1216, +880...`. */
export const addressLine = (address: OrderAddress): string =>
  [
    fullName(address),
    addressText(address).streetAddress,
    address.cityName,
    [address.districtName, address.zipPostalCode].filter(Boolean).join(' '),
    address.phone,
  ]
    .filter((part) => part && part.trim() !== '')
    .join(', ');

/** The customer's address: the account's email, else the order's. */
const recipientOf = (
  order: EmailedOrder,
): { to: string; toName: string } | null => {
  const to =
    order.customerEmail ??
    order.billingAddress.email ??
    order.shippingAddress.email;
  return to ? { to, toName: fullName(order.billingAddress) } : null;
};

const itemRows = (order: EmailedOrder): EmailRow[] =>
  order.items.map((item) => [
    `${item.quantity} × ${item.productName}${item.attributeInfo ? ` (${item.attributeInfo})` : ''}`,
    formatPrice(item.subTotal),
  ]);

/** The totals as the order page shows them; zero discounts and fees left out. */
const totalRows = (order: EmailedOrder): EmailRow[] => {
  const subTotalDiscount = order.orderSubTotalDiscount ?? 0;
  return [
    ['Subtotal', formatPrice(order.orderSubtotal)],
    ...(subTotalDiscount > 0
      ? [['Discount', formatPrice(-subTotalDiscount)] as const]
      : []),
    [
      `Shipping (${order.shippingMethodName})`,
      formatPrice(order.orderShipping),
    ],
    ...(order.paymentMethodAdditionalFee > 0
      ? [
          [
            `${order.paymentMethodName} fee`,
            formatPrice(order.paymentMethodAdditionalFee),
          ] as const,
        ]
      : []),
    ...(order.orderDiscount > 0
      ? [['Order discount', formatPrice(-order.orderDiscount)] as const]
      : []),
  ];
};

const orderTable = (order: EmailedOrder) => ({
  rows: [...itemRows(order), ...totalRows(order)],
  totalRows: [['Total', formatPrice(order.orderTotal)] as const],
});

/** What templates of order emails can show; see ORDER_TOKENS. */
export function orderTokens(order: EmailedOrder): MessageTokens {
  const billing = order.billingAddress;
  const table = orderTable(order);
  return {
    'Order.OrderNumber': order.customOrderNumber,
    'Order.CustomerFirstName': fullName(billing),
    'Order.CustomerFullName': fullName(billing),
    'Order.CustomerEmail': recipientOf(order)?.to ?? '',
    'Order.CustomerPhone': billing.phone ?? '',
    'Order.PaymentMethod': order.paymentMethodName,
    'Order.PaymentStatus': order.paymentStatus,
    'Order.ShippingMethod': order.shippingMethodName,
    'Order.ShippingAddress': addressLine(order.shippingAddress),
    'Order.BillingAddress': addressLine(billing),
    'Order.OrderTotal': formatPrice(order.orderTotal),
    'Order.CustomerNote': order.customerNote ?? '',
    'Order.Products': { html: emailTable(table.rows, table.totalRows) },
  };
}

const customerEmail = (
  order: EmailedOrder,
  store: StoreIdentity,
  template: EmailTemplate,
  subject: string,
  body: EmailBody,
): EmailMessage[] => {
  const recipient = recipientOf(order);
  if (!recipient) return [];
  return [
    {
      template,
      ...recipient,
      ...renderEmail(store, subject, body),
      orderId: order.orderId,
      customerId: order.customerId,
      tokens: orderTokens(order),
    },
  ];
};

/**
 * The emails a new order sends: the customer's confirmation, and the
 * store's notification when `storeOwnerEmail` is set.
 */
export function orderPlacedEmails(
  order: EmailedOrder,
  store: StoreIdentity,
  storeOwnerEmail: string | null,
): EmailMessage[] {
  const number = order.customOrderNumber;
  const name = fullName(order.billingAddress);
  const emails = customerEmail(
    order,
    store,
    EmailTemplate.OrderPlacedCustomer,
    `Order ${number} received`,
    {
      heading: 'Thank you for your order',
      paragraphs: [
        `Hi ${name}, we have received your order ${number}. We will let you know when it ships.`,
        `Payment: ${order.paymentMethodName}. Delivery by ${order.shippingMethodName} to ${addressLine(order.shippingAddress)}.`,
      ],
      ...orderTable(order),
    },
  );
  if (storeOwnerEmail) {
    const customer = order.billingAddress;
    emails.push({
      template: EmailTemplate.OrderPlacedStoreOwner,
      to: storeOwnerEmail,
      toName: store.name,
      ...renderEmail(store, `New order ${number}`, {
        heading: `New order ${number}`,
        paragraphs: [
          `${fullName(customer)} (${[recipientOf(order)?.to, customer.phone].filter(Boolean).join(', ')}) ordered for ${formatPrice(order.orderTotal)}, paying by ${order.paymentMethodName}.`,
          `Delivery by ${order.shippingMethodName} to ${addressLine(order.shippingAddress)}.`,
          ...(order.customerNote
            ? [`Customer's note: ${order.customerNote}`]
            : []),
        ],
        ...orderTable(order),
      }),
      orderId: order.orderId,
      customerId: order.customerId,
      tokens: orderTokens(order),
    });
  }
  return emails;
}

/**
 * The email an action on the order sends the customer: shipped, delivered,
 * cancelled or returned. None for the others.
 */
export function orderActionEmails(
  order: EmailedOrder,
  action: OrderAction,
  store: StoreIdentity,
): EmailMessage[] {
  const number = order.customOrderNumber;
  const name = fullName(order.billingAddress);
  switch (action) {
    case OrderAction.Ship:
      return customerEmail(
        order,
        store,
        EmailTemplate.OrderShipped,
        `Order ${number} has shipped`,
        {
          heading: 'Your order is on its way',
          paragraphs: [
            `Hi ${name}, your order ${number} has shipped by ${order.shippingMethodName} to ${addressLine(order.shippingAddress)}.`,
            ...(order.paymentStatus === PaymentStatus.Pending
              ? [
                  `Please have ${formatPrice(order.orderTotal)} ready to pay on delivery.`,
                ]
              : []),
          ],
          ...orderTable(order),
        },
      );
    case OrderAction.Deliver:
      return customerEmail(
        order,
        store,
        EmailTemplate.OrderDelivered,
        `Order ${number} has been delivered`,
        {
          heading: 'Your order has been delivered',
          paragraphs: [
            `Hi ${name}, your order ${number} has been delivered. Thank you for shopping with ${store.name}.`,
          ],
          ...orderTable(order),
        },
      );
    case OrderAction.Cancel:
      return customerEmail(
        order,
        store,
        EmailTemplate.OrderCancelled,
        `Order ${number} has been cancelled`,
        {
          heading: 'Your order has been cancelled',
          paragraphs: [
            `Hi ${name}, your order ${number} has been cancelled.`,
            'If you did not expect this, please contact us.',
          ],
          ...orderTable(order),
        },
      );
    case OrderAction.Return:
      return customerEmail(
        order,
        store,
        EmailTemplate.OrderReturned,
        `Order ${number} came back to us`,
        {
          heading: 'Your order came back to us',
          paragraphs: [
            `Hi ${name}, your order ${number} was not accepted on delivery, so it came back to us and has been cancelled. You owe nothing for it.`,
            'If this is a mistake, please contact us or place the order again.',
          ],
          ...orderTable(order),
        },
      );
    default:
      return [];
  }
}
