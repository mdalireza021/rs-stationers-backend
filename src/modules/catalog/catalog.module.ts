import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductVariantResolver } from './product-variant.resolver.js';
import { ProductRepository } from './product.repository.js';
import {
  Manufacturer,
  ManufacturerSchema,
} from './schemas/manufacturer.schema.js';
import { Product, ProductSchema } from './schemas/product.schema.js';

/**
 * Products and brands, shared by the product pages and the shopping cart. No
 * routes of its own.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Product.name, schema: ProductSchema },
      { name: Manufacturer.name, schema: ManufacturerSchema },
    ]),
  ],
  providers: [
    ProductRepository,
    ManufacturerRepository,
    ProductVariantResolver,
  ],
  exports: [ProductRepository, ManufacturerRepository, ProductVariantResolver],
})
export class CatalogModule {}
