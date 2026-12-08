import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { DuplicateSeNameError, isDuplicateKeyOn } from './catalog.errors.js';
import { Category } from './schemas/category.schema.js';
import { seNameFamily } from './se-name.js';

/** What an administrator sets on a category. */
export type CategoryInput = Omit<
  Category,
  'categoryId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

const NOT_DELETED = { deleted: { $ne: true } };

/**
 * MongoDB access for categories. Returns plain objects with schema defaults
 * filled in (see ProductRepository). Deleted categories are never returned.
 */
@Injectable()
export class CategoryRepository {
  constructor(
    @InjectModel(Category.name) private readonly categories: Model<Category>,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * Every category, published or not, in display order. A store has few
   * enough to load them all, and the tree needs every ancestor anyway.
   */
  async findAll(): Promise<Category[]> {
    const categories = await this.categories
      .find(NOT_DELETED)
      .sort({ displayOrder: 1, name: 1, categoryId: 1 })
      .exec();
    return categories.map((category) => category.toObject<Category>());
  }

  /**
   * The ids and seNames of the categories, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    const found = await this.categories
      .find({ seName: seNameFamily(base) })
      .select({ categoryId: 1, seName: 1 })
      .lean<Pick<Category, 'categoryId' | 'seName'>[]>()
      .exec();
    return found.map((item) => ({ id: item.categoryId, seName: item.seName }));
  }

  async findById(categoryId: number): Promise<Category | null> {
    const category = await this.categories
      .findOne({ categoryId, ...NOT_DELETED })
      .exec();
    return category ? category.toObject<Category>() : null;
  }

  /** @throws DuplicateSeNameError when another category uses the seName. */
  async create(input: CategoryInput): Promise<Category> {
    const categoryId = await this.ids.next(ID_SEQUENCES.CATEGORY);
    try {
      const created = await this.categories.create({ ...input, categoryId });
      return created.toObject<Category>();
    } catch (error) {
      throw this.duplicateOr(error, input.seName);
    }
  }

  /**
   * Replaces what an administrator sets; null when there is no such category.
   * @throws DuplicateSeNameError when another category uses the seName.
   */
  async update(
    categoryId: number,
    input: CategoryInput,
  ): Promise<Category | null> {
    try {
      const updated = await this.categories
        .findOneAndUpdate(
          { categoryId, ...NOT_DELETED },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .exec();
      return updated ? updated.toObject<Category>() : null;
    } catch (error) {
      throw this.duplicateOr(error, input.seName);
    }
  }

  /**
   * Soft-deletes the category and moves its subcategories up to its parent,
   * so they stay in the store. False when there is no such category.
   */
  async softDelete(categoryId: number): Promise<boolean> {
    const before = await this.categories
      .findOneAndUpdate(
        { categoryId, ...NOT_DELETED },
        { $set: { deleted: true } },
      )
      .lean<Category>()
      .exec();
    if (!before) return false;
    await this.categories
      .updateMany(
        { parentCategoryId: categoryId, ...NOT_DELETED },
        { $set: { parentCategoryId: before.parentCategoryId ?? null } },
      )
      .exec();
    return true;
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, 'seName')
      ? new DuplicateSeNameError(seName)
      : error;
  }
}
