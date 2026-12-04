import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CartMigrationService } from './cart-migration.service.js';
import {
  ShoppingCartItem,
  ShoppingCartItemSchema,
} from './schemas/shopping-cart-item.schema.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';

/**
 * Cart storage without the cart routes, so the customer module can merge a
 * guest's cart on sign-in: `ShoppingCartModule` itself imports
 * `CustomerModule`, so the customer module cannot import it.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ShoppingCartItem.name, schema: ShoppingCartItemSchema },
    ]),
    // For the products' maximum quantities when merging.
    CatalogModule,
  ],
  providers: [ShoppingCartRepository, CartMigrationService],
  exports: [ShoppingCartRepository, CartMigrationService],
})
export class ShoppingCartDataModule {}
