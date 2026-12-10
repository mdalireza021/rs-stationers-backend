import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AdminAttributesController } from './admin-attributes.controller.js';
import { AdminCategoryAttributesController } from './admin-category-attributes.controller.js';
import { AdminSpecificationsController } from './admin-specifications.controller.js';
import { AttributeRepository } from './attribute.repository.js';
import { AttributesService } from './attributes.service.js';
import { CategoryAttributeRepository } from './category-attribute.repository.js';
import { CategoryAttributesService } from './category-attributes.service.js';
import { SpecificationRepository } from './specification.repository.js';
import { SpecificationsService } from './specifications.service.js';

/**
 * Attribute definitions, which categories use them, and product
 * specifications, in the `catalog` schema. Variants are not built here.
 */
@Module({
  imports: [IdSequenceModule],
  controllers: [
    AdminAttributesController,
    AdminCategoryAttributesController,
    AdminSpecificationsController,
  ],
  providers: [
    AttributesService,
    CategoryAttributesService,
    SpecificationsService,
    AttributeRepository,
    CategoryAttributeRepository,
    SpecificationRepository,
    TransactionRunner,
  ],
  // The variants module validates axes and options against them.
  exports: [
    AttributeRepository,
    CategoryAttributeRepository,
    SpecificationRepository,
  ],
})
export class AttributesModule {}
