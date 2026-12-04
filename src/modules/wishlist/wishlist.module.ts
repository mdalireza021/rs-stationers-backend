import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { WishlistController } from './wishlist.controller.js';
import { WishlistService } from './wishlist.service.js';

/**
 * The wishlist routes. Wishlist lines live with the cart lines
 * (`shopping_cart_items`, `shoppingCartType: Wishlist`), so this module uses
 * the cart's storage, owner resolution and add-to-cart checks.
 */
@Module({
  imports: [CatalogModule, ShoppingCartModule],
  controllers: [WishlistController],
  providers: [WishlistService],
})
export class WishlistModule {}
