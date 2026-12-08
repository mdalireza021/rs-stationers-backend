import {
  OrderStatus,
  ShippingStatus,
} from '../../src/modules/order/order-status.js';
import type {
  Order,
  OrderAddress,
  OrderItem,
} from '../../src/modules/order/schemas/order.schema.js';
import { PaymentStatus } from '../../src/modules/payment/payment-status.js';

/** Jane's delivery address in Mirpur, Dhaka. */
export const janeAddress = (
  change: Partial<OrderAddress> = {},
): OrderAddress => ({
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phone: '+8801700000000',
  districtId: 14,
  districtName: 'Dhaka',
  cityId: 6,
  cityName: 'Mirpur',
  area: 'Mirpur 10',
  streetAddress: 'House 12, Road 5',
  zipPostalCode: '1216',
  ...change,
});

/** Two medium red sneakers, from the combination `1:11|2:21`. */
export const sneakerItem = (change: Partial<OrderItem> = {}): OrderItem => ({
  productId: 1001,
  productName: 'Classic Canvas Sneaker',
  productSeName: 'classic-canvas-sneaker',
  sku: 'SNK-11-21',
  attributes: [
    { attributeId: 1, valueIds: [11] },
    { attributeId: 2, valueIds: [21] },
  ],
  attributeInfo: 'Color: Red; Size: M',
  stockKey: '1:11|2:21',
  pictureUrl: null,
  quantity: 2,
  unitPrice: 1450,
  subTotal: 2900,
  discount: 0,
  ...change,
});

/** Three 100-page notebooks, from the product's own stock. */
export const notebookItem = (change: Partial<OrderItem> = {}): OrderItem => ({
  productId: 1002,
  productName: 'A5 Spiral Notebook',
  productSeName: 'a5-spiral-notebook',
  sku: 'NB-A5',
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributeInfo: 'Pages: 100 pages',
  stockKey: null,
  pictureUrl: null,
  quantity: 3,
  unitPrice: 120,
  subTotal: 360,
  discount: 0,
  ...change,
});

/** Customer 5's cash on delivery order 7, just placed. */
export const placedOrder = (change: Partial<Order> = {}): Order => ({
  orderId: 7,
  customOrderNumber: 'RS-000007',
  customerId: 5,
  customerEmail: 'jane@example.com',
  ownerKey: 'customer:5',
  idempotencyKey: 'checkout-0001',
  requestHash: 'request-hash-0001',
  orderStatus: OrderStatus.Pending,
  paymentStatus: PaymentStatus.Pending,
  shippingStatus: ShippingStatus.NotYetShipped,
  paymentMethodSystemName: 'Payments.CashOnDelivery',
  paymentMethodName: 'Cash on delivery',
  shippingMethodId: 1,
  shippingMethodName: 'Standard delivery',
  shippingAddress: janeAddress(),
  billingAddress: janeAddress(),
  items: [sneakerItem(), notebookItem()],
  orderSubtotal: 3260,
  orderSubTotalDiscount: 0,
  orderShipping: 60,
  paymentMethodAdditionalFee: 0,
  orderDiscount: 0,
  orderTotal: 3320,
  discounts: [],
  customerNote: null,
  notes: [
    {
      note: 'The order was placed',
      displayToCustomer: false,
      createdAt: new Date('2026-12-04T12:00:00Z'),
    },
  ],
  confirmedAt: null,
  processingAt: null,
  paidAt: null,
  shippedAt: null,
  deliveredAt: null,
  cancelledAt: null,
  returnedAt: null,
  createdAt: new Date('2026-12-04T12:00:00Z'),
  ...change,
});
