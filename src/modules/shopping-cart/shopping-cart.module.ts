import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShippingModule } from '../shipping/shipping.module.js';
import { CartOwnerService } from './cart-owner.service.js';
import { ShoppingCartDataModule } from './shopping-cart-data.module.js';
import { ShoppingCartController } from './shopping-cart.controller.js';
import { ShoppingCartService } from './shopping-cart.service.js';

@Module({
  imports: [
    ShoppingCartDataModule,
    CatalogModule,
    // For CustomerSessionService: a Token must still belong to its account.
    CustomerModule,
    // For the minimum order subtotal the cart warns about.
    SettingsModule,
    // For the shipping estimate.
    ShippingModule,
    // For discounts and coupon codes.
    DiscountDataModule,
  ],
  controllers: [ShoppingCartController],
  providers: [ShoppingCartService, CartOwnerService],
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
