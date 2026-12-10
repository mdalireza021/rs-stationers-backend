import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AttributesModule } from '../attributes/attributes.module.js';
import { AdminVariantImagesController } from './admin-variant-images.controller.js';
import { AdminVariantsController } from './admin-variants.controller.js';
import { VariantAxesService } from './variant-axes.service.js';
import { VariantGeneratorService } from './variant-generator.service.js';
import { VariantMediaService } from './variant-media.service.js';
import { VariantsRepository } from './variants.repository.js';
import { VariantsService } from './variants.service.js';

/**
 * Variant axes, the variant generator, variants and their pictures. Prices and
 * stock are not handled here.
 */
@Module({
  imports: [IdSequenceModule, AttributesModule],
  controllers: [AdminVariantsController, AdminVariantImagesController],
  providers: [
    VariantsService,
    VariantAxesService,
    VariantGeneratorService,
    VariantMediaService,
    VariantsRepository,
    TransactionRunner,
  ],
  // The pricing module finds and locks products and variants through it.
  exports: [VariantsRepository],
})
export class VariantsModule {}
