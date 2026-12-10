import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { DirectoryModule } from '../directory/directory.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { EmailModule } from '../email/email.module.js';
import { PaymentModule } from '../payment/payment.module.js';
import { PushModule } from '../push/push.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShippingModule } from '../shipping/shipping.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { AdminOrderController } from './admin-order.controller.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { InvoiceService } from './invoice/invoice.service.js';
import { OrderAdminService } from './order-admin.service.js';
import { OrderEditService } from './order-edit.service.js';
import { OrderController } from './order.controller.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';
import { ShippingQuoteService } from './shipping-quote.service.js';

/** Checkout, the customer's orders and the admin order API. */
@Module({
  imports: [
    IdSequenceModule,
    // Products, prices and stock.
    CatalogModule,
    // The new catalog's variants and the stock of their order lines.
    CatalogLinesModule,
    InventoryModule,
    // The cart, its lines and adding to it (reorder).
    ShoppingCartModule,
    // CustomerSessionService and the address book.
    CustomerModule,
    DirectoryModule,
    // The shopper's discounts and their usage.
    DiscountDataModule,
    SettingsModule,
    ShippingModule,
    PaymentModule,
    // Order emails go into its outbox.
    EmailModule,
    // Order updates push to the customer's phone.
    PushModule,
  ],
  controllers: [CheckoutController, OrderController, AdminOrderController],
  providers: [
    CheckoutService,
    InvoiceService,
    OrderService,
    OrderAdminService,
    OrderEditService,
    OrderProcessingService,
    OrderRepository,
    ShippingQuoteService,
    TransactionRunner,
  ],
})
export class OrderModule {}
