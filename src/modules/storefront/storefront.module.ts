import { Module } from '@nestjs/common';
import { WidgetZoneModule } from '../widget-zone/widget-zone.module.js';
import { StorefrontCatalogService } from './catalog.service.js';
import { StorefrontProductsService } from './products.service.js';
import { StorefrontCatalogController } from './storefront-catalog.controller.js';
import { StorefrontProductsController } from './storefront-products.controller.js';
import { StorefrontWidgetZonesController } from './storefront-widget-zones.controller.js';
import { StorefrontWidgetZonesService } from './storefront-widget-zones.service.js';
import { StorefrontRepository } from './storefront.repository.js';

/** What customers read of the new catalog. It writes nothing. */
@Module({
  // The widget zones the shop owner fills.
  imports: [WidgetZoneModule],
  controllers: [
    StorefrontProductsController,
    StorefrontCatalogController,
    StorefrontWidgetZonesController,
  ],
  providers: [
    StorefrontProductsService,
    StorefrontCatalogService,
    StorefrontWidgetZonesService,
    StorefrontRepository,
  ],
})
export class StorefrontModule {}
