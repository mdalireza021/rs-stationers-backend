import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { CartOwnerService } from './cart-owner.service.js';
import {
  ShoppingCartItem,
  ShoppingCartItemSchema,
} from './schemas/shopping-cart-item.schema.js';
import { ShoppingCartController } from './shopping-cart.controller.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';
import { ShoppingCartService } from './shopping-cart.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ShoppingCartItem.name, schema: ShoppingCartItemSchema },
    ]),
    CatalogModule,
    // For CustomerSessionService: a Token must still belong to its account.
    CustomerModule,
  ],
  controllers: [ShoppingCartController],
  providers: [ShoppingCartService, ShoppingCartRepository, CartOwnerService],
  // The product page shows how many items are in the caller's cart.
  exports: [ShoppingCartRepository, CartOwnerService],
})
export class ShoppingCartModule {}
