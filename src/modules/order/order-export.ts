import type { CsvColumn } from '../../common/csv/csv.js';
import { itemLabel } from './order-edit.js';
import type { Order } from './schemas/order.schema.js';

export type OrderExportRow = Omit<Order, 'notes'>;

/** The columns of the admin order export: one line per order. */
export const ORDER_EXPORT_COLUMNS: readonly CsvColumn<OrderExportRow>[] = [
  { header: 'orderId', value: (order) => order.orderId },
  { header: 'customOrderNumber', value: (order) => order.customOrderNumber },
  { header: 'createdAt', value: (order) => order.createdAt },
  { header: 'customerId', value: (order) => order.customerId },
  { header: 'customerEmail', value: (order) => order.customerEmail },
  { header: 'orderStatus', value: (order) => order.orderStatus },
  { header: 'paymentStatus', value: (order) => order.paymentStatus },
  { header: 'shippingStatus', value: (order) => order.shippingStatus },
  { header: 'paymentMethod', value: (order) => order.paymentMethodName },
  { header: 'shippingMethod', value: (order) => order.shippingMethodName },
  {
    header: 'itemCount',
    value: (order) => order.items.reduce((sum, item) => sum + item.quantity, 0),
  },
  {
    header: 'items',
    value: (order) =>
      order.items
        .map((item) => `${item.quantity} × ${itemLabel(item)}`)
        .join(' | '),
  },
  { header: 'orderSubtotal', value: (order) => order.orderSubtotal },
  {
    header: 'orderSubTotalDiscount',
    value: (order) => order.orderSubTotalDiscount ?? 0,
  },
  { header: 'orderShipping', value: (order) => order.orderShipping },
  {
    header: 'paymentMethodAdditionalFee',
    value: (order) => order.paymentMethodAdditionalFee,
  },
  { header: 'orderDiscount', value: (order) => order.orderDiscount },
  { header: 'orderTotal', value: (order) => order.orderTotal },
  {
    header: 'shippingName',
    value: ({ shippingAddress: to }) => `${to.firstName} ${to.lastName}`,
  },
  { header: 'shippingPhone', value: (order) => order.shippingAddress.phone },
  {
    header: 'shippingDistrict',
    value: (order) => order.shippingAddress.districtName,
  },
  { header: 'shippingCity', value: (order) => order.shippingAddress.cityName },
  { header: 'shippingArea', value: (order) => order.shippingAddress.area },
  {
    header: 'shippingStreetAddress',
    value: (order) => order.shippingAddress.streetAddress,
  },
  { header: 'paidAt', value: (order) => order.paidAt },
  { header: 'shippedAt', value: (order) => order.shippedAt },
  { header: 'deliveredAt', value: (order) => order.deliveredAt },
  { header: 'cancelledAt', value: (order) => order.cancelledAt },
];
