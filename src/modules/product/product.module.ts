import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { ProductController } from './product.controller.js';
import { ProductService } from './product.service.js';

@Module({
  imports: [
    CatalogModule,
    // For the number of items in the cart, shown on the product page.
    ShoppingCartModule,
  ],
  controllers: [ProductController],
  providers: [ProductService],
})
export class ProductModule {}
