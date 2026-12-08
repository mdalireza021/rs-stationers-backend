import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { ProductController } from './product.controller.js';
import { ProductService } from './product.service.js';

@Module({
  imports: [
    CatalogModule,
    // For the number of items in the cart, shown on the product page.
    ShoppingCartModule,
    // The shopper's discounts, in the prices.
    DiscountDataModule,
    // Whether the cart and wishlist are on, and the return policy.
    SettingsModule,
  ],
  controllers: [ProductController],
  providers: [ProductService],
})
export class ProductModule {}
