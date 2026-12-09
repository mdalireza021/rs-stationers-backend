import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { categories } from '../../database/schema/catalog.js';
import { DuplicateSeNameError, isDuplicateKeyOn } from './catalog.errors.js';
import type { Category } from './schemas/category.schema.js';
import { seNameFamily } from './se-name.js';

/** What an administrator sets on a category. */
export type CategoryInput = Omit<
  Category,
  'categoryId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

const NOT_DELETED = eq(categories.deleted, false);

/** Names the unique index on `se_name`, for duplicate detection. */
export const CATEGORY_SE_NAME_UNIQUE = 'categories_se_name_uq';

const normalize = (input: CategoryInput): CategoryInput => ({
  ...input,
  name: input.name.trim(),
  seName: input.seName.trim().toLowerCase(),
});

/**
 * PostgreSQL access for categories. Deleted categories are never returned.
 */
@Injectable()
export class CategoryRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * Every category, published or not, in display order. A store has few
   * enough to load them all, and the tree needs every ancestor anyway.
   */
  async findAll(): Promise<Category[]> {
    return this.db
      .select()
      .from(categories)
      .where(NOT_DELETED)
      .orderBy(
        asc(categories.displayOrder),
        asc(categories.name),
        asc(categories.categoryId),
      );
  }

  /**
   * The ids and seNames of the categories, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    return this.db
      .select({ id: categories.categoryId, seName: categories.seName })
      .from(categories)
      .where(sql`${categories.seName} ~ ${seNameFamily(base).source}`);
  }

  async findById(categoryId: number): Promise<Category | null> {
    const [category] = await this.db
      .select()
      .from(categories)
      .where(and(eq(categories.categoryId, categoryId), NOT_DELETED));
    return category ?? null;
  }

  /** @throws DuplicateSeNameError when another category uses the seName. */
  async create(input: CategoryInput): Promise<Category> {
    const categoryId = await this.ids.next(ID_SEQUENCES.CATEGORY);
    const values = normalize(input);
    try {
      const [created] = await this.db
        .insert(categories)
        .values({ ...values, categoryId })
        .returning();
      return created;
    } catch (error) {
      throw this.duplicateOr(error, values.seName);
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
    const values = normalize(input);
    try {
      const [updated] = await this.db
        .update(categories)
        .set(values)
        .where(and(eq(categories.categoryId, categoryId), NOT_DELETED))
        .returning();
      return updated ?? null;
    } catch (error) {
      throw this.duplicateOr(error, values.seName);
    }
  }

  /**
   * Soft-deletes the category and moves its subcategories up to its parent,
   * so they stay in the store. False when there is no such category.
   */
  async softDelete(categoryId: number): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select({ parentCategoryId: categories.parentCategoryId })
        .from(categories)
        .where(and(eq(categories.categoryId, categoryId), NOT_DELETED))
        .for('update');
      if (!before) return false;
      await tx
        .update(categories)
        .set({ deleted: true })
        .where(eq(categories.categoryId, categoryId));
      await tx
        .update(categories)
        .set({ parentCategoryId: before.parentCategoryId })
        .where(and(eq(categories.parentCategoryId, categoryId), NOT_DELETED));
      return true;
    });
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, CATEGORY_SE_NAME_UNIQUE)
      ? new DuplicateSeNameError(seName)
      : error;
  }
}
