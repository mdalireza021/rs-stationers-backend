import { Module } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { CartCleanupService } from './cart-cleanup.service.js';
import { CartMigrationService } from './cart-migration.service.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';

/**
 * Cart storage without the cart routes, so the customer module can merge a
 * guest's cart on sign-in: `ShoppingCartModule` itself imports
 * `CustomerModule`, so the customer module cannot import it.
 */
@Module({
  imports: [
    // For the products' maximum quantities when merging.
    CatalogModule,
    CatalogLinesModule,
    // Coupon codes move with the cart, and go with it.
    DiscountDataModule,
  ],
  providers: [
    ShoppingCartRepository,
    CartMigrationService,
    CartCleanupService,
    TransactionRunner,
  ],
  exports: [ShoppingCartRepository, CartMigrationService, CartCleanupService],
})
export class ShoppingCartDataModule {}
