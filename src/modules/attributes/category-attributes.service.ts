import { Injectable } from '@nestjs/common';
import { AttributeRepository } from './attribute.repository.js';
import { toAttributeDto } from './attributes.service.js';
import { AttributeErrorCode, AttributeException } from './attributes.errors.js';
import { CategoryAttributeRepository } from './category-attribute.repository.js';
import type {
  CategoryAttributeDto,
  CategoryAttributeFormDto,
} from './dto/category-attribute.dto.js';

/** Which attributes a category's products are described and varied by. */
@Injectable()
export class CategoryAttributesService {
  constructor(
    private readonly links: CategoryAttributeRepository,
    private readonly attributes: AttributeRepository,
  ) {}

  async list(categoryCode: number): Promise<CategoryAttributeDto[]> {
    const effective = await this.links.effective(
      await this.requireCategory(categoryCode),
    );
    const options = await this.attributes.optionsOf(
      effective.map((item) => item.attribute.id),
    );
    return effective.map(({ attribute, ...item }) => ({
      ...toAttributeDto(attribute, options),
      isRequired: item.isRequired,
      isFilterable: item.isFilterable,
      isVariantGenerating: attribute.scope === 'VARIANT_OPTION',
      displayOrder: item.displayOrder,
      inherited: item.inherited,
      sourceCategoryId: item.sourceCategoryCode,
    }));
  }

  async assign(
    categoryCode: number,
    attributeCode: number,
    form: CategoryAttributeFormDto,
  ): Promise<CategoryAttributeDto[]> {
    const categoryId = await this.requireCategory(categoryCode);
    const attributeId = await this.requireAttribute(attributeCode);
    await this.links.save(categoryId, attributeId, {
      isRequired: form.isRequired ?? false,
      isFilterable: form.isFilterable ?? false,
      displayOrder: form.displayOrder ?? 0,
    });
    return this.list(categoryCode);
  }

  /** Stored product values stay until the product's list is next saved. */
  async remove(
    categoryCode: number,
    attributeCode: number,
  ): Promise<CategoryAttributeDto[]> {
    const categoryId = await this.requireCategory(categoryCode);
    const attributeId = await this.requireAttribute(attributeCode);
    if (!(await this.links.remove(categoryId, attributeId))) {
      throw new AttributeException(AttributeErrorCode.AssignmentNotFound);
    }
    return this.list(categoryCode);
  }

  private async requireCategory(code: number): Promise<string> {
    const id = await this.links.categoryId(code);
    if (!id) {
      throw new AttributeException(AttributeErrorCode.CategoryNotFound);
    }
    return id;
  }

  private async requireAttribute(code: number): Promise<string> {
    const row = await this.attributes.findByCode(code);
    if (!row) {
      throw new AttributeException(AttributeErrorCode.AttributeNotFound);
    }
    return row.id;
  }
}
