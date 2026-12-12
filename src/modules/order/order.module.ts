import { Module } from '@nestjs/common';
import { StorefrontCouponsController } from './storefront-coupons.controller.js';
import { StorefrontCouponsService } from './storefront-coupons.service.js';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CouponModule } from '../coupon/coupon.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { DirectoryModule } from '../directory/directory.module.js';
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
    // Pricing a coupon and each order's use of it.
    CouponModule,
    // The cart, its lines and adding to it (reorder).
    ShoppingCartModule,
    // CustomerSessionService and the address book.
    CustomerModule,
    DirectoryModule,
    SettingsModule,
    ShippingModule,
    PaymentModule,
    // Order emails go into its outbox.
    EmailModule,
    // Order updates push to the customer's phone.
    PushModule,
  ],
  controllers: [
    StorefrontCouponsController,
    CheckoutController,
    OrderController,
    AdminOrderController,
  ],
  providers: [
    StorefrontCouponsService,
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
