import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  like,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  containsPattern,
  prefixPattern,
} from '../../common/utils/like.util.js';
import { skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { productInCategory } from '../../database/product-in-category.js';
import {
  catalogBrands as brands,
  catalogCategories as categories,
  catalogInventoryLevels as levels,
  catalogProductCategories as productCategories,
  catalogProductMedia as media,
  catalogProducts as products,
  catalogProductSlugHistory as slugHistory,
  catalogProductVariants as variants,
  catalogVariantPrices as prices,
} from '../../database/schema/product-catalog.js';
import type { Executor } from '../attributes/attribute.repository.js';
import type { ProductQueryDto } from './dto/product.dto.js';

export type ProductRow = typeof products.$inferSelect;

export interface ProductVariantTotals {
  productId: string;
  variantCount: number;
  minPrice: string | null;
  maxPrice: string | null;
  availableQty: number;
}

/** Products with their categories, slugs and list figures. */
@Injectable()
export class ProductRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** A product that is not deleted; `lock` holds it for the transaction. */
  async find(
    code: number,
    executor: Executor = this.db,
    lock = false,
  ): Promise<ProductRow | undefined> {
    const query = executor
      .select()
      .from(products)
      .where(and(eq(products.code, code), isNull(products.deletedAt)));
    const [row] = await (lock ? query.for('no key update') : query);
    return row;
  }

  async page(
    filter: ProductQueryDto,
  ): Promise<{ rows: ProductRow[]; total: number }> {
    const pattern = filter.search ? containsPattern(filter.search) : undefined;
    const where = and(
      isNull(products.deletedAt),
      filter.status ? eq(products.status, filter.status) : undefined,
      filter.productType
        ? eq(products.productType, filter.productType)
        : undefined,
      filter.brandId
        ? exists(
            this.db
              .select({ one: sql`1` })
              .from(brands)
              .where(
                and(
                  eq(brands.id, products.brandId),
                  eq(brands.code, filter.brandId),
                ),
              ),
          )
        : undefined,
      filter.categoryId ? productInCategory(filter.categoryId) : undefined,
      pattern
        ? or(
            ilike(products.name, pattern),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(variants)
                .where(
                  and(
                    eq(variants.productId, products.id),
                    isNull(variants.deletedAt),
                    or(
                      ilike(variants.sku, pattern),
                      ilike(variants.barcode, pattern),
                    ),
                  ),
                ),
            ),
          )
        : undefined,
    );
    const sortBy = filter.sortBy ?? 'createdAt';
    // Newest first unless asked otherwise.
    const order = filter.sortOrder ?? (sortBy.endsWith('At') ? 'desc' : 'asc');
    const direction = order === 'desc' ? desc : asc;
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(products)
        .where(where)
        .orderBy(direction(products[sortBy]), direction(products.code))
        .limit(filter.pageSize)
        .offset(skipOf(filter)),
      this.db.select({ total: count() }).from(products).where(where),
    ]);
    return { rows, total };
  }

  async brandsById(ids: string[]) {
    if (ids.length === 0) return [];
    return this.db
      .select({ id: brands.id, code: brands.code, name: brands.name })
      .from(brands)
      .where(inArray(brands.id, ids));
  }

  /** Each product's categories, the primary one first. */
  async categoriesOf(productIds: string[], executor: Executor = this.db) {
    if (productIds.length === 0) return [];
    return executor
      .select({
        productId: productCategories.productId,
        isPrimary: productCategories.isPrimary,
        categoryRowId: categories.id,
        categoryId: categories.code,
        name: categories.name,
      })
      .from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(
        and(
          inArray(productCategories.productId, productIds),
          isNull(categories.deletedAt),
        ),
      )
      .orderBy(desc(productCategories.isPrimary), asc(categories.name));
  }

  /** The products' own pictures, not those of one variant. */
  async images(productIds: string[], executor: Executor = this.db) {
    if (productIds.length === 0) return [];
    return executor
      .select()
      .from(media)
      .where(and(inArray(media.productId, productIds), isNull(media.variantId)))
      .orderBy(asc(media.displayOrder), asc(media.code));
  }

  async totals(productIds: string[]): Promise<ProductVariantTotals[]> {
    if (productIds.length === 0) return [];
    return this.db
      .select({
        productId: variants.productId,
        variantCount: sql<number>`count(distinct ${variants.id})`.mapWith(
          Number,
        ),
        minPrice: sql<string | null>`min(${prices.regularPrice})`,
        maxPrice: sql<string | null>`max(${prices.regularPrice})`,
        availableQty:
          sql<number>`coalesce(sum(${levels.availableQty}), 0)`.mapWith(Number),
      })
      .from(variants)
      .leftJoin(prices, eq(prices.variantId, variants.id))
      .leftJoin(levels, eq(levels.variantId, variants.id))
      .where(
        and(
          inArray(variants.productId, productIds),
          isNull(variants.deletedAt),
        ),
      )
      .groupBy(variants.productId);
  }

  /** Used slugs, current or former, starting with `base`. */
  async slugsLike(base: string): Promise<string[]> {
    const pattern = prefixPattern(base);
    const rows = await this.db
      .select({ slug: products.slug })
      .from(products)
      .where(like(products.slug, pattern))
      .union(
        this.db
          .select({ slug: slugHistory.slug })
          .from(slugHistory)
          .where(like(slugHistory.slug, pattern)),
      );
    return rows.map((row) => row.slug);
  }

  /** Whether another product used to have the slug. */
  async isFormerSlug(
    slug: string,
    productId: string | undefined,
    executor: Executor,
  ): Promise<boolean> {
    const rows = await executor
      .select({ slug: slugHistory.slug })
      .from(slugHistory)
      .where(
        and(
          eq(slugHistory.slug, slug),
          productId ? ne(slugHistory.productId, productId) : undefined,
        ),
      );
    return rows.length > 0;
  }

  async rememberSlug(
    productId: string,
    oldSlug: string,
    newSlug: string,
    executor: Executor,
  ): Promise<void> {
    await executor.delete(slugHistory).where(eq(slugHistory.slug, newSlug));
    await executor
      .insert(slugHistory)
      .values({ slug: oldSlug, productId })
      .onConflictDoNothing();
  }

  async replaceCategories(
    productId: string,
    categoryIds: string[],
    executor: Executor,
  ): Promise<void> {
    await executor
      .delete(productCategories)
      .where(eq(productCategories.productId, productId));
    if (categoryIds.length > 0) {
      await executor.insert(productCategories).values(
        categoryIds.map((categoryId, i) => ({
          productId,
          categoryId,
          isPrimary: i === 0,
        })),
      );
    }
  }

  async hasReservedStock(
    productId: string,
    executor: Executor,
  ): Promise<boolean> {
    const rows = await executor
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(levels, eq(levels.variantId, variants.id))
      .where(and(eq(variants.productId, productId), gt(levels.reservedQty, 0)))
      .limit(1);
    return rows.length > 0;
  }
}
