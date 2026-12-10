import { Module } from '@nestjs/common';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminCartViewService } from './admin-cart-view.service.js';
import { AdminCustomerCartController } from './admin-customer-cart.controller.js';
import { AdminShoppingCartController } from './admin-shopping-cart.controller.js';
import { CartOwnerService } from './cart-owner.service.js';
import { ShoppingCartDataModule } from './shopping-cart-data.module.js';
import { ShoppingCartController } from './shopping-cart.controller.js';
import { ShoppingCartService } from './shopping-cart.service.js';

@Module({
  imports: [
    ShoppingCartDataModule,
    CatalogModule,
    // The new catalog's variant lines.
    CatalogLinesModule,
    // For CustomerSessionService: a Token must still belong to its account;
    // the admin cart lists name their customers.
    CustomerModule,
    // For the minimum order subtotal the cart warns about.
    SettingsModule,
    // For discounts and coupon codes.
    DiscountDataModule,
  ],
  controllers: [
    ShoppingCartController,
    AdminShoppingCartController,
    AdminCustomerCartController,
  ],
  providers: [ShoppingCartService, CartOwnerService, AdminCartViewService],
  // The product page shows how many items are in the caller's cart; the
  // wishlist moves lines into the cart with the cart's own checks.
  exports: [
    ShoppingCartDataModule,
    DiscountDataModule,
    CartOwnerService,
    ShoppingCartService,
  ],
})
export class ShoppingCartModule {}
