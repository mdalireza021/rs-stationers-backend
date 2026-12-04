/** Whether an order has been paid for, as nopCommerce's payment status. */
export enum PaymentStatus {
  Pending = 'Pending',
  Paid = 'Paid',
  /** Will never be paid: the order was cancelled before payment. */
  Voided = 'Voided',
}
