import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { AdminCategoryController } from './admin-category.controller.js';
import { AdminManufacturerController } from './admin-manufacturer.controller.js';
import { AdminProductController } from './admin-product.controller.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { CategoryAdminService } from './category-admin.service.js';
import { CategoryRepository } from './category.repository.js';
import { ManufacturerAdminService } from './manufacturer-admin.service.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductAdminService } from './product-admin.service.js';
import { SeNameService } from './se-name.service.js';
import { ProductVariantResolver } from './product-variant.resolver.js';
import { ProductRepository } from './product.repository.js';
import {
  Manufacturer,
  ManufacturerSchema,
} from './schemas/manufacturer.schema.js';
import { Category, CategorySchema } from './schemas/category.schema.js';
import { Product, ProductSchema } from './schemas/product.schema.js';

/**
 * Categories, brands and products: the storefront catalog routes, their
 * admin routes, and the repositories and variant resolver the product pages
 * and the cart share.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Product.name, schema: ProductSchema },
      { name: Manufacturer.name, schema: ManufacturerSchema },
      { name: Category.name, schema: CategorySchema },
    ]),
    // Public ids for new categories, brands and products.
    IdSequenceModule,
    // The discounts anyone gets, in list prices.
    DiscountDataModule,
  ],
  providers: [
    ProductRepository,
    ManufacturerRepository,
    CategoryRepository,
    ProductVariantResolver,
    CatalogService,
    CategoryAdminService,
    ManufacturerAdminService,
    ProductAdminService,
    SeNameService,
  ],
  controllers: [
    CatalogController,
    AdminCategoryController,
    AdminManufacturerController,
    AdminProductController,
  ],
  exports: [
    ProductRepository,
    ManufacturerRepository,
    // Discount targets are checked against the categories.
    CategoryRepository,
    ProductVariantResolver,
    // The home page shows the featured products.
    CatalogService,
  ],
})
export class CatalogModule {}
