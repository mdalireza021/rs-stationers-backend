import { Module } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { WishlistController } from './wishlist.controller.js';
import { WishlistService } from './wishlist.service.js';

/**
 * The wishlist routes. Wishlist lines live with the cart lines
 * (`shopping_cart_items`, `shoppingCartType: Wishlist`), so this module uses
 * the cart's storage, owner resolution and add-to-cart checks.
 */
@Module({
  // The shopper's discounts, in the prices.
  imports: [CatalogModule, ShoppingCartModule, DiscountDataModule],
  controllers: [WishlistController],
  providers: [WishlistService, TransactionRunner],
})
export class WishlistModule {}
