import { Module } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { CartToWishlistController } from './cart-to-wishlist.controller.js';
import { WishlistController } from './wishlist.controller.js';
import { WishlistService } from './wishlist.service.js';

/**
 * The wishlist routes. Wishlist lines live with the cart lines
 * (`shopping_cart_items`, `shoppingCartType: Wishlist`), so this module uses
 * the cart's storage, owner resolution and add-to-cart checks.
 */
@Module({
  // The shopper's discounts, in the prices; whether the wishlist is on.
  imports: [
    CatalogModule,
    ShoppingCartModule,
    DiscountDataModule,
    SettingsModule,
  ],
  controllers: [WishlistController, CartToWishlistController],
  providers: [WishlistService, TransactionRunner],
})
export class WishlistModule {}
