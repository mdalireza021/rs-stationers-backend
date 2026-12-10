import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, isNull, like } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  containsPattern,
  prefixPattern,
} from '../../common/utils/like.util.js';
import { sanitizeContentHtml } from '../../common/utils/html-sanitizer.js';
import { skipOf, type Page } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  catalogCategories as categories,
  catalogCategoryAttributes as categoryAttributes,
  catalogProductCategories as productCategories,
  catalogProducts as products,
  type CatalogStatus,
} from '../../database/schema/product-catalog.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import {
  CatalogErrorCode,
  CatalogException,
  translatingCatalogConstraints,
} from './catalog.errors.js';
import type {
  CategoryDto,
  CatalogCategoryFormDto,
  CategoryQueryDto,
} from './dto/taxonomy.dto.js';
import { checkSlug, slugFromName } from './slug.js';

type CategoryRow = typeof categories.$inferSelect;

const parents = alias(categories, 'parents');

const columns = (form: CatalogCategoryFormDto) => ({
  name: form.name,
  description: form.description ? sanitizeContentHtml(form.description) : null,
  imageUrl: form.imageUrl || null,
  displayOrder: form.displayOrder ?? 0,
  showOnHomepage: form.showOnHomepage ?? false,
  includeInTopMenu: form.includeInTopMenu ?? true,
  metaTitle: form.metaTitle || null,
  metaDescription: form.metaDescription || null,
  metaKeywords: form.metaKeywords || null,
});

const toDto = (row: CategoryRow, parentCode: number | null): CategoryDto => ({
  categoryId: row.code,
  parentId: parentCode,
  name: row.name,
  slug: row.slug,
  description: row.description,
  imageUrl: row.imageUrl,
  status: row.status,
  displayOrder: row.displayOrder,
  showOnHomepage: row.showOnHomepage,
  includeInTopMenu: row.includeInTopMenu,
  metaTitle: row.metaTitle,
  metaDescription: row.metaDescription,
  metaKeywords: row.metaKeywords,
});

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(query: CategoryQueryDto): Promise<Page<CategoryDto>> {
    const where = and(
      isNull(categories.deletedAt),
      query.search
        ? ilike(categories.name, containsPattern(query.search))
        : undefined,
      query.status ? eq(categories.status, query.status) : undefined,
      query.parentId === undefined
        ? undefined
        : query.parentId === 0
          ? isNull(categories.parentId)
          : eq(parents.code, query.parentId),
    );
    const direction = query.sortOrder === 'desc' ? desc : asc;
    const column = categories[query.sortBy ?? 'displayOrder'];
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ row: categories, parentCode: parents.code })
        .from(categories)
        .leftJoin(parents, eq(parents.id, categories.parentId))
        .where(where)
        .orderBy(direction(column), asc(categories.code))
        .limit(query.pageSize)
        .offset(skipOf(query)),
      this.db
        .select({ total: count() })
        .from(categories)
        .leftJoin(parents, eq(parents.id, categories.parentId))
        .where(where),
    ]);
    return {
      items: rows.map(({ row, parentCode }) => toDto(row, parentCode)),
      totalCount: total,
    };
  }

  async get(code: number): Promise<CategoryDto> {
    const [found] = await this.db
      .select({ row: categories, parentCode: parents.code })
      .from(categories)
      .leftJoin(parents, eq(parents.id, categories.parentId))
      .where(and(eq(categories.code, code), isNull(categories.deletedAt)));
    if (!found) throw new CatalogException(CatalogErrorCode.CategoryNotFound);
    return toDto(found.row, found.parentCode);
  }

  async create(form: CatalogCategoryFormDto): Promise<CategoryDto> {
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_CATEGORY);
    const slug = form.slug
      ? checkSlug(form.slug)
      : await slugFromName(form.name, (base) => this.slugsLike(base));
    await translatingCatalogConstraints(() =>
      this.transactions.run(async (tx) => {
        await tx.insert(categories).values({
          ...columns(form),
          code,
          slug,
          status: form.status ?? 'ACTIVE',
          parentId: await this.parentRowId(form.parentId, tx),
        });
      }),
    );
    return this.get(code);
  }

  async update(
    code: number,
    form: CatalogCategoryFormDto,
  ): Promise<CategoryDto> {
    await translatingCatalogConstraints(() =>
      this.transactions.run(async (tx) => {
        const category = await this.lock(code, tx);
        await tx
          .update(categories)
          .set({
            ...columns(form),
            slug: form.slug ? checkSlug(form.slug) : category.slug,
            status: form.status ?? category.status,
            parentId: await this.parentRowId(form.parentId, tx),
            updatedAt: new Date(),
          })
          .where(eq(categories.id, category.id));
      }),
    );
    return this.get(code);
  }

  async setStatus(code: number, status: CatalogStatus): Promise<CategoryDto> {
    await this.transactions.run(async (tx) => {
      const category = await this.lock(code, tx);
      await tx
        .update(categories)
        .set({ status, updatedAt: new Date() })
        .where(eq(categories.id, category.id));
    });
    return this.get(code);
  }

  /** Soft delete; refused while it has subcategories or products. */
  async delete(code: number): Promise<void> {
    await this.transactions.run(async (tx) => {
      const category = await this.lock(code, tx);
      const [{ children }] = await tx
        .select({ children: count() })
        .from(categories)
        .where(
          and(
            eq(categories.parentId, category.id),
            isNull(categories.deletedAt),
          ),
        );
      const [{ used }] = await tx
        .select({ used: count() })
        .from(productCategories)
        .innerJoin(products, eq(products.id, productCategories.productId))
        .where(
          and(
            eq(productCategories.categoryId, category.id),
            isNull(products.deletedAt),
          ),
        );
      if (children > 0 || used > 0) {
        throw new CatalogException(
          CatalogErrorCode.CategoryInUse,
          `It has ${children} subcategories and ${used} products`,
        );
      }
      await tx
        .delete(categoryAttributes)
        .where(eq(categoryAttributes.categoryId, category.id));
      await tx
        .update(categories)
        .set({ deletedAt: new Date() })
        .where(eq(categories.id, category.id));
    });
  }

  /** The parent, held so it cannot be deleted before the commit. */
  private async parentRowId(
    code: number | null | undefined,
    tx: Transaction,
  ): Promise<string | null> {
    if (code == null) return null;
    const [row] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.code, code), isNull(categories.deletedAt)))
      .for('share');
    if (!row) throw new CatalogException(CatalogErrorCode.CategoryNotFound);
    return row.id;
  }

  private async lock(code: number, tx: Transaction): Promise<CategoryRow> {
    const [row] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.code, code), isNull(categories.deletedAt)))
      .for('no key update');
    if (!row) throw new CatalogException(CatalogErrorCode.CategoryNotFound);
    return row;
  }

  private async slugsLike(base: string): Promise<string[]> {
    const rows = await this.db
      .select({ slug: categories.slug })
      .from(categories)
      .where(like(categories.slug, prefixPattern(base)));
    return rows.map((row) => row.slug);
  }
}
