import { Injectable, StreamableFile } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/configuration.js';
import type { Order } from '../schemas/order.schema.js';
import { renderInvoicePdf } from './invoice.pdf.js';

/** Invoices are built when asked for; nothing is stored. */
@Injectable()
export class InvoiceService {
  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  /** The order's invoice as a download named `invoice-<order number>.pdf`. */
  async file(order: Order): Promise<StreamableFile> {
    const body = await renderInvoicePdf(order, {
      name: this.config.get('app.name', { infer: true }),
      url: this.config.get('store.websiteUrl', { infer: true }),
    });
    return new StreamableFile(body, {
      type: 'application/pdf',
      disposition: `attachment; filename="invoice-${order.customOrderNumber}.pdf"`,
      length: body.length,
    });
  }
}
