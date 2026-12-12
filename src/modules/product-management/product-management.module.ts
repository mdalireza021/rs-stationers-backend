import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AttributesModule } from '../attributes/attributes.module.js';
import { VariantPricingModule } from '../variant-pricing/variant-pricing.module.js';
import { VariantsModule } from '../variants/variants.module.js';
import { AdminBrandsController } from './admin-brands.controller.js';
import { AdminCategoriesController } from './admin-categories.controller.js';
import { AdminProductImagesController } from './admin-product-images.controller.js';
import { AdminProductsController } from './admin-products.controller.js';
import { BrandsService } from './brands.service.js';
import { CategoriesService } from './categories.service.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductRepository } from './product.repository.js';
import { ProductsService } from './products.service.js';

/** Brands, categories, products and product pictures of the new catalog. */
@Module({
  imports: [
    IdSequenceModule,
    AttributesModule,
    VariantsModule,
    VariantPricingModule,
  ],
  controllers: [
    AdminBrandsController,
    AdminCategoriesController,
    AdminProductsController,
    AdminProductImagesController,
  ],
  providers: [
    BrandsService,
    CategoriesService,
    ProductsService,
    ProductImagesService,
    ProductRepository,
    TransactionRunner,
  ],
  // Widget zones list products the way the product list does.
  exports: [ProductsService, ProductRepository],
})
export class ProductManagementModule {}
