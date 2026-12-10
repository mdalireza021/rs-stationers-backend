import { Module } from '@nestjs/common';
import { CatalogLineRepository } from './catalog-line.repository.js';

/** The new catalog's variants as the cart, checkout and orders read them. */
@Module({
  providers: [CatalogLineRepository],
  exports: [CatalogLineRepository],
})
export class CatalogLinesModule {}
