import { Module } from '@nestjs/common';
import { StorefrontCatalogService } from './catalog.service.js';
import { StorefrontProductsService } from './products.service.js';
import { StorefrontCatalogController } from './storefront-catalog.controller.js';
import { StorefrontProductsController } from './storefront-products.controller.js';
import { StorefrontRepository } from './storefront.repository.js';

/** What customers read of the new catalog. It writes nothing. */
@Module({
  controllers: [StorefrontProductsController, StorefrontCatalogController],
  providers: [
    StorefrontProductsService,
    StorefrontCatalogService,
    StorefrontRepository,
  ],
})
export class StorefrontModule {}
