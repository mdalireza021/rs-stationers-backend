import {
  placedOrder,
  sneakerItem,
} from '../../../../test/fixtures/order.fixtures.js';
import { pdfPageCount, pdfText } from '../../../../test/fixtures/pdf.js';
import { OrderStatus } from '../order-status.js';
import { renderInvoicePdf } from './invoice.pdf.js';

const store = { name: 'Rs Stationers', url: 'https://shop.example.com' };

describe('renderInvoicePdf', () => {
  it('shows the order, shipping information, products and totals', async () => {
    const pdf = await renderInvoicePdf(placedOrder(), store);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const text = pdfText(pdf);
    for (const expected of [
      'Rs Stationers',
      'https://shop.example.com',
      'Order number: RS-000007',
      'Order ID: 7',
      'Order date: 4 December 2026',
      'Payment status: Pending',
      'Jane Doe',
      'Phone: +8801700000000',
      'House 12, Road 5, Mirpur 10',
      'Mirpur, Dhaka 1216',
      'Classic Canvas Sneaker',
      'Color: Red; Size: M',
      'SNK-11-21',
      'tk 1,450.00',
      'tk 2,900.00',
      'Subtotal',
      'tk 3,260.00',
      'Order total',
      'tk 3,320.00',
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('CANCELLED');
    expect(text).not.toContain('Discount');
    expect(pdfPageCount(pdf)).toBe(1);
  });

  it('shows discounts and fees, and marks a cancelled order', async () => {
    const text = pdfText(
      await renderInvoicePdf(
        placedOrder({
          orderStatus: OrderStatus.Cancelled,
          orderSubTotalDiscount: 100,
          orderDiscount: 50,
          paymentMethodAdditionalFee: 20,
        }),
        { ...store, url: null },
      ),
    );

    expect(text).toContain('CANCELLED');
    expect(text).toContain('-tk 100.00');
    expect(text).toContain('-tk 50.00');
    expect(text).toContain('Payment method fee');
    expect(text).not.toContain('https://');
  });

  it('replaces characters the font cannot draw', async () => {
    const text = pdfText(
      await renderInvoicePdf(
        placedOrder({
          items: [sneakerItem({ productName: 'স্কুল ব্যাগ (Bag)' })],
        }),
        store,
      ),
    );

    expect(text).toContain('? ? (Bag)');
  });

  it('continues a long order on more pages', async () => {
    const pdf = await renderInvoicePdf(
      placedOrder({
        items: Array.from({ length: 60 }, (_, i) =>
          sneakerItem({ sku: `SKU-${i}` }),
        ),
      }),
      store,
    );

    expect(pdfPageCount(pdf)).toBeGreaterThan(1);
    expect(pdfText(pdf)).toContain('SKU-59');
  });
});
