// So that every type check finds the font modules, not only the project's own.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./pdfkit-standard-fonts.d.ts" />
import * as pdfkit from 'pdfkit';
import PDFDocument from 'pdfkit';
import helvetica from 'pdfkit/standard-fonts/Helvetica';
import helveticaBold from 'pdfkit/standard-fonts/HelveticaBold';
import { STORE_COUNTRY } from '../../directory/address.constants.js';
import { formatPrice } from '../../catalog/price.formatter.js';
import { addressText } from '../../directory/stored-address.js';
import { OrderStatus } from '../order-status.js';
import type { Order, OrderItem } from '../schemas/order.schema.js';

// pdfkit would otherwise load these from disk on first use. Importing them
// makes sure a deployment packages them. `@types/pdfkit` lacks the function.
(
  pdfkit as unknown as { registerStdFonts: (...fonts: object[]) => void }
).registerStdFonts(helvetica, helveticaBold);

export interface InvoiceStore {
  name: string;
  /** Left off the invoice when null. */
  url: string | null;
}

const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const MARGIN = 40;
const GREY = '#666666';
const BLACK = '#000000';
const RED = '#b00020';
const LINE = '#cccccc';

/** The characters of Windows-1252 outside ASCII and Latin-1. */
const CP1252_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const UNPRINTABLE = new RegExp(`[^ -~\\u00a0-\\u00ff${CP1252_EXTRAS}]+`, 'g');

/**
 * Text the built-in PDF fonts can draw. They are Latin only, so each run of
 * other characters (e.g. Bangla) becomes `?` instead of garbled letters.
 */
const printable = (text: string): string =>
  text.replace(/\s+/g, ' ').replace(UNPRINTABLE, '?').trim();

const storeDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** The product table: `x` from the left margin; the widths fill an A4 page. */
const COLUMNS = [
  { title: 'Product', x: 0, width: 220, align: 'left' },
  { title: 'SKU', x: 228, width: 92, align: 'left' },
  { title: 'Qty', x: 324, width: 30, align: 'right' },
  { title: 'Price', x: 358, width: 76, align: 'right' },
  { title: 'Total', x: 438, width: 77, align: 'right' },
] as const;

type Doc = InstanceType<typeof PDFDocument>;

const contentWidth = (doc: Doc): number => doc.page.width - MARGIN * 2;
const contentBottom = (doc: Doc): number => doc.page.height - MARGIN;

function rule(doc: Doc, y: number): void {
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + contentWidth(doc), y)
    .lineWidth(0.5)
    .strokeColor(LINE)
    .stroke();
}

/** Draws a line of text at `y` and returns where the next one starts. */
function line(
  doc: Doc,
  text: string,
  y: number,
  { font = REGULAR, size = 10, color = BLACK, x = MARGIN, width = 250 } = {},
): number {
  doc.font(font).fontSize(size).fillColor(color);
  doc.text(printable(text), x, y, { width });
  return doc.y + 2;
}

function header(doc: Doc, order: Order, store: InvoiceStore): number {
  let left = line(doc, store.name, MARGIN, { font: BOLD, size: 20 });
  if (store.url) left = line(doc, store.url, left, { color: GREY });

  const x = MARGIN + 300;
  const width = contentWidth(doc) - 300;
  const right = { x, width };
  let y = line(doc, 'INVOICE', MARGIN, { ...right, font: BOLD, size: 16 });
  if (order.orderStatus === OrderStatus.Cancelled) {
    y = line(doc, 'CANCELLED', y, { ...right, font: BOLD, color: RED });
  }
  for (const text of [
    `Order number: ${order.customOrderNumber}`,
    `Order ID: ${order.orderId}`,
    `Order date: ${storeDate.format(order.createdAt)}`,
    `Payment method: ${order.paymentMethodName}`,
    `Payment status: ${order.paymentStatus}`,
  ]) {
    y = line(doc, text, y, right);
  }

  const end = Math.max(left, y) + 8;
  rule(doc, end);
  return end + 12;
}

function shipping(doc: Doc, order: Order, top: number): number {
  const address = order.shippingAddress;
  const { fullName, streetAddress } = addressText(address);
  const area = [address.cityName, address.districtName]
    .filter(Boolean)
    .join(', ');
  const rows = [
    fullName,
    address.phone ? `Phone: ${address.phone}` : null,
    address.email ? `Email: ${address.email}` : null,
    streetAddress,
    [area, address.zipPostalCode].filter(Boolean).join(' '),
    STORE_COUNTRY.name,
    `Shipping method: ${order.shippingMethodName}`,
  ];

  let y = line(doc, 'Shipping information', top, { font: BOLD, size: 12 });
  for (const row of rows) {
    if (row) y = line(doc, row, y, { width: contentWidth(doc) });
  }
  return y + 12;
}

function tableHead(doc: Doc, y: number): number {
  doc.font(BOLD).fontSize(10).fillColor(BLACK);
  for (const column of COLUMNS) {
    doc.text(column.title, MARGIN + column.x, y, {
      width: column.width,
      align: column.align,
    });
  }
  rule(doc, y + 16);
  return y + 22;
}

function itemRow(doc: Doc, item: OrderItem, top: number): number {
  const cells = [
    item.productName,
    item.sku ?? '-',
    String(item.quantity),
    formatPrice(item.unitPrice),
    formatPrice(item.subTotal),
  ].map(printable);
  const attributes = printable(item.attributeInfo);
  const [product, sku] = COLUMNS;

  doc.font(REGULAR).fontSize(8);
  const attributesHeight = attributes
    ? doc.heightOfString(attributes, { width: product.width }) + 2
    : 0;
  doc.fontSize(10);
  const nameHeight = doc.heightOfString(cells[0], { width: product.width });
  const height = Math.max(
    nameHeight + attributesHeight,
    doc.heightOfString(cells[1], { width: sku.width }),
  );

  let y = top;
  if (y + height + 8 > contentBottom(doc)) {
    doc.addPage();
    y = tableHead(doc, MARGIN);
  }

  doc.font(REGULAR).fontSize(10).fillColor(BLACK);
  COLUMNS.forEach((column, index) => {
    doc.text(cells[index], MARGIN + column.x, y, {
      width: column.width,
      align: column.align,
    });
  });
  if (attributes) {
    doc.fontSize(8).fillColor(GREY);
    doc.text(attributes, MARGIN, y + nameHeight + 2, { width: product.width });
  }
  rule(doc, y + height + 4);
  return y + height + 10;
}

/** The stored totals. Product discounts are already inside the subtotal. */
function totals(doc: Doc, order: Order, top: number): void {
  const rows: [string, number][] = [['Subtotal', order.orderSubtotal]];
  if (order.orderSubTotalDiscount) {
    rows.push(['Subtotal discount', -order.orderSubTotalDiscount]);
  }
  rows.push(['Shipping', order.orderShipping]);
  if (order.paymentMethodAdditionalFee) {
    rows.push(['Payment method fee', order.paymentMethodAdditionalFee]);
  }
  if (order.orderDiscount) {
    rows.push(['Discount', -order.orderDiscount]);
  }
  rows.push(['Order total', order.orderTotal]);

  let y = top + 4;
  // Kept together on one page.
  if (y + rows.length * 18 > contentBottom(doc)) {
    doc.addPage();
    y = MARGIN;
  }
  rows.forEach(([label, amount], index) => {
    const last = index === rows.length - 1;
    doc
      .font(last ? BOLD : REGULAR)
      .fontSize(last ? 12 : 10)
      .fillColor(BLACK);
    doc.text(label, MARGIN + 250, y, { width: 150, align: 'right' });
    doc.text(formatPrice(amount), MARGIN + 408, y, {
      width: 107,
      align: 'right',
    });
    y += 18;
  });
}

/** The order's invoice as an A4 PDF. */
export function renderInvoicePdf(
  order: Order,
  store: InvoiceStore,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      info: { Title: `Invoice ${order.customOrderNumber}`, Author: store.name },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    let y = shipping(doc, order, header(doc, order, store));
    y = tableHead(doc, y);
    for (const item of order.items) y = itemRow(doc, item, y);
    totals(doc, order, y);

    doc.end();
  });
}
