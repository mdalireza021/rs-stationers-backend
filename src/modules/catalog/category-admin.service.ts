import { Injectable } from '@nestjs/common';
import { slugify } from '../../common/utils/slug.util.js';
import { toAdminCategoryDto, toCategoryInput } from './catalog-admin.mapper.js';
import {
  invalid,
  notFound,
  SENAME_EMPTY_ERROR,
  seNameInUse,
} from './catalog-admin.errors.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import { wouldCreateCycle } from './category-tree.js';
import {
  type CategoryInput,
  CategoryRepository,
} from './category.repository.js';
import type {
  AdminCategoryDto,
  CategoryFormDto,
} from './dto/admin/admin-category.dto.js';
import { ProductRepository } from './product.repository.js';
import { DiscountRepository } from '../discount/discount.repository.js';

/** Category management for administrators. */
@Injectable()
export class CategoryAdminService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
  ) {}

  /** Every category that is not deleted, in display order. */
  async list(): Promise<AdminCategoryDto[]> {
    return (await this.categories.findAll()).map(toAdminCategoryDto);
  }

  /** @throws NotFoundException when there is no such category. */
  async get(categoryId: number): Promise<AdminCategoryDto> {
    const category = await this.categories.findById(categoryId);
    if (!category) throw notFound('category', categoryId);
    return toAdminCategoryDto(category);
  }

  /**
   * @throws BadRequestException when the parent does not exist or the seName is empty.
   * @throws ConflictException when another category uses the seName.
   */
  async create(form: CategoryFormDto): Promise<AdminCategoryDto> {
    const input = await this.validInput(form, null);
    try {
      return toAdminCategoryDto(await this.categories.create(input));
    } catch (error) {
      throw this.conflictOr(error);
    }
  }

  /**
   * Replaces the category.
   * @throws NotFoundException when there is no such category.
   * @throws BadRequestException when the parent does not exist, is the
   *   category or one of its subcategories, or the seName is empty.
   * @throws ConflictException when another category uses the seName.
   */
  async update(
    categoryId: number,
    form: CategoryFormDto,
  ): Promise<AdminCategoryDto> {
    if (!(await this.categories.findById(categoryId))) {
      throw notFound('category', categoryId);
    }
    const input = await this.validInput(form, categoryId);
    let updated;
    try {
      updated = await this.categories.update(categoryId, input);
    } catch (error) {
      throw this.conflictOr(error);
    }
    if (!updated) throw notFound('category', categoryId);
    return toAdminCategoryDto(updated);
  }

  /**
   * Soft-deletes the category: its subcategories move up to its parent, and
   * products and discounts no longer list it.
   * @throws NotFoundException when there is no such category.
   */
  async delete(categoryId: number): Promise<void> {
    if (!(await this.categories.softDelete(categoryId))) {
      throw notFound('category', categoryId);
    }
    await this.products.removeCategory(categoryId);
    await this.discounts.removeTarget('categoryIds', categoryId);
  }

  private async validInput(
    form: CategoryFormDto,
    categoryId: number | null,
  ): Promise<CategoryInput> {
    const errors: string[] = [];
    const seName = slugify(form.seName ?? form.name);
    if (!seName) errors.push(SENAME_EMPTY_ERROR);

    const parentId = form.parentCategoryId ?? null;
    if (parentId !== null) {
      const categories = await this.categories.findAll();
      if (!categories.some((category) => category.categoryId === parentId)) {
        errors.push(`Parent category ${parentId} does not exist`);
      } else if (
        categoryId !== null &&
        wouldCreateCycle(categories, categoryId, parentId)
      ) {
        errors.push(
          'A category cannot be placed under itself or one of its subcategories',
        );
      }
    }

    if (errors.length > 0) throw invalid('category', errors);
    return toCategoryInput(form, seName);
  }

  private conflictOr(error: unknown): unknown {
    return error instanceof DuplicateSeNameError
      ? seNameInUse('category', error.seName)
      : error;
  }
}
