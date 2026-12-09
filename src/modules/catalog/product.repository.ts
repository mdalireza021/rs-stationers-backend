import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  arrayContains,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  productCombinations,
  products,
} from '../../database/schema/catalog.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { attributeValueKey } from './attribute-key.js';
import {
  type CatalogFilterOptions,
  type CatalogFilters,
  type CatalogScope,
  catalogFilter,
  catalogSort,
  type ProductSorting,
  VISIBLE_PRODUCT,
} from './catalog-query.js';
import {
  DuplicateSeNameError,
  isDuplicateKeyOn,
  ProductIntegrityError,
} from './catalog.errors.js';
import { productIntegrityErrors } from './product-integrity.js';
import {
  type ProductReplacement,
  withStoredValues,
} from './product-replacement.js';
import type {
  Product,
  ProductAttributeCombination,
} from './schemas/product.schema.js';
import { seNameFamily } from './se-name.js';

/** The database, or the transaction a caller is running. */
type Executor = Database | Transaction;

/** Names the unique index on `se_name`, for duplicate detection. */
export const PRODUCT_SE_NAME_UNIQUE = 'products_se_name_uq';

/** What an administrator sets on a product. */
export type ProductInput = Omit<
  Product,
  'productId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

/** Filters of the admin product list. */
export interface AdminProductQuery {
  /** Part of the name, SKU or seName, ignoring case. */
  text?: string;
  categoryId?: number;
  manufacturerId?: number;
  published?: boolean;
}

const NOT_DELETED = eq(products.deleted, false);

/** A product as an export reads it. */
export type ProductExportRow = Pick<
  Product,
  | 'productId'
  | 'name'
  | 'sku'
  | 'seName'
  | 'published'
  | 'price'
  | 'oldPrice'
  | 'stockQuantity'
  | 'categoryIds'
  | 'manufacturerIds'
  | 'showOnHomepage'
  | 'markAsNew'
  | 'isFreeShipping'
  | 'createdAt'
  | 'updatedAt'
> & { combinations?: Pick<ProductAttributeCombination, 'stockQuantity'>[] };

type ProductRow = typeof products.$inferSelect;
type CombinationRow = typeof productCombinations.$inferSelect;

const toCombination = (row: CombinationRow): ProductAttributeCombination => ({
  attributes: row.attributes,
  attributesKey: row.attributesKey,
  sku: row.sku,
  stockQuantity: row.stockQuantity,
  overriddenPrice: row.overriddenPrice,
  overriddenOldPrice: row.overriddenOldPrice,
  pictureId: row.pictureId,
});

/** The product as the rest of the app reads it, without the search vector. */
/** A copy of `item` without `key`. */
function without<T extends object, K extends keyof T>(
  item: T,
  key: K,
): Omit<T, K> {
  const copy: Partial<T> = { ...item };
  delete copy[key];
  return copy as Omit<T, K>;
}

const toProduct = (
  row: ProductRow,
  combinations: ProductAttributeCombination[],
): Product => {
  return { ...without(row, 'searchVector'), combinations };
};

/** The product as it is stored: keyed combinations, trimmed text, checked. */
function prepare(input: ProductInput): ProductInput {
  const combinations = input.combinations.map((combination) => ({
    ...combination,
    attributesKey: attributeValueKey(combination.attributes),
    sku: combination.sku?.trim() || null,
  }));
  const prepared = {
    ...input,
    name: input.name.trim(),
    seName: input.seName.trim().toLowerCase(),
    sku: input.sku?.trim() || null,
    combinations,
  };
  const errors = productIntegrityErrors(prepared);
  if (errors.length > 0) throw new ProductIntegrityError(errors);
  return prepared;
}

const combinationValues = (
  productId: number,
  combinations: readonly ProductAttributeCombination[],
) =>
  combinations.map((combination, position) => ({
    productId,
    position,
    attributes: combination.attributes,
    attributesKey: combination.attributesKey,
    sku: combination.sku,
    stockQuantity: combination.stockQuantity,
    overriddenPrice: combination.overriddenPrice,
    overriddenOldPrice: combination.overriddenOldPrice,
    pictureId: combination.pictureId,
  }));

/**
 * PostgreSQL access for products and their combinations. Returns plain
 * objects. Deleted products are never returned.
 */
@Injectable()
export class ProductRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** The product with this id, or null when there is none or it is hidden. */
  async findPublished(productId: number): Promise<Product | null> {
    const [product] = await this.load(
      and(eq(products.productId, productId), VISIBLE_PRODUCT) as SQL,
    );
    return product ?? null;
  }

  /** The published products among these ids, in no particular order. */
  async findPublishedByIds(productIds: readonly number[]): Promise<Product[]> {
    if (productIds.length === 0) return [];
    return this.load(
      and(
        inArray(products.productId, [...new Set(productIds)]),
        VISIBLE_PRODUCT,
      ) as SQL,
    );
  }

  /** One page of the visible products in `scope` that pass `filters`. */
  async findCatalogPage(
    scope: CatalogScope,
    filters: CatalogFilters,
    sorting: ProductSorting,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const where = catalogFilter(scope, filters);
    const [items, [total]] = await Promise.all([
      this.load(
        where,
        catalogSort(sorting, scope.text),
        skipOf(page),
        page.pageSize,
      ),
      this.db.select({ value: count() }).from(products).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /**
   * What the visible products in `scope` can be narrowed by: their price
   * range, brands and specification values, whatever filters are applied.
   */
  async findFilterOptions(scope: CatalogScope): Promise<CatalogFilterOptions> {
    const where = catalogFilter(scope);
    const [[price], manufacturers, specifications] = await Promise.all([
      this.db
        .select({
          min: sql<number | null>`min(${products.price})::float8`,
          max: sql<number | null>`max(${products.price})::float8`,
        })
        .from(products)
        .where(where),
      this.db
        .selectDistinct({
          id: sql<number>`unnest(${products.manufacturerIds})`,
        })
        .from(products)
        .where(where),
      this.db
        .select({
          name: sql<string>`spec->>'name'`,
          values: sql<string[]>`array_agg(distinct spec->>'value')`,
        })
        .from(
          sql`${products} cross join jsonb_array_elements(${products.specifications}) as spec` as unknown as typeof products,
        )
        .where(where)
        .groupBy(sql`spec->>'name'`)
        .orderBy(sql`spec->>'name'`),
    ]);
    return {
      priceRange:
        price.min === null || price.max === null
          ? null
          : { min: price.min, max: price.max },
      manufacturerIds: manufacturers.map((m) => m.id).sort((a, b) => a - b),
      specifications: specifications.map((entry) => ({
        name: entry.name,
        values: [...entry.values].sort((a, b) => a.localeCompare(b)),
      })),
    };
  }

  /** Which of these products exist, published or not (deleted ones do not). */
  async existingIds(productIds: readonly number[]): Promise<Set<number>> {
    if (productIds.length === 0) return new Set();
    const found = await this.db
      .select({ productId: products.productId })
      .from(products)
      .where(and(inArray(products.productId, [...productIds]), NOT_DELETED));
    return new Set(found.map((product) => product.productId));
  }

  /**
   * The ids and seNames of the products, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    return this.db
      .select({ id: products.productId, seName: products.seName })
      .from(products)
      .where(sql`${products.seName} ~ ${seNameFamily(base).source}`);
  }

  /** The product with this id, published or not; null when there is none. */
  async findById(productId: number): Promise<Product | null> {
    const [product] = await this.load(
      and(eq(products.productId, productId), NOT_DELETED) as SQL,
    );
    return product ?? null;
  }

  /** One page of every product, newest first, for the admin list. */
  async findAdminPage(
    query: AdminProductQuery,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const where = adminFilter(query);
    const [items, [total]] = await Promise.all([
      this.load(where, [desc(products.productId)], skipOf(page), page.pageSize),
      this.db.select({ value: count() }).from(products).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /**
   * Up to `limit` products that pass the filters, newest first, for an
   * export: without descriptions, pictures, specifications and attributes,
   * and with only the stock of each combination.
   */
  async findAdminExport(
    query: AdminProductQuery,
    limit: number,
  ): Promise<ProductExportRow[]> {
    const rows = await this.db
      .select({
        productId: products.productId,
        name: products.name,
        sku: products.sku,
        seName: products.seName,
        published: products.published,
        price: products.price,
        oldPrice: products.oldPrice,
        stockQuantity: products.stockQuantity,
        categoryIds: products.categoryIds,
        manufacturerIds: products.manufacturerIds,
        showOnHomepage: products.showOnHomepage,
        markAsNew: products.markAsNew,
        isFreeShipping: products.isFreeShipping,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .where(adminFilter(query))
      .orderBy(desc(products.productId))
      .limit(limit);
    if (rows.length === 0) return [];
    const stocks = await this.db
      .select({
        productId: productCombinations.productId,
        stockQuantity: productCombinations.stockQuantity,
      })
      .from(productCombinations)
      .where(
        inArray(
          productCombinations.productId,
          rows.map((row) => row.productId),
        ),
      )
      .orderBy(asc(productCombinations.position), asc(productCombinations.id));
    return rows.map((row) => ({
      ...row,
      combinations: stocks
        .filter((stock) => stock.productId === row.productId)
        .map(({ stockQuantity }) => ({ stockQuantity })),
    }));
  }

  /**
   * Saves a new product under the next product id, keying its combinations
   * and checking its integrity.
   * @throws DuplicateSeNameError when another product uses the seName.
   * @throws ProductIntegrityError when the product breaks its integrity rules.
   */
  async create(input: ProductInput): Promise<Product> {
    const values = prepare(input);
    const productId = await this.ids.next(ID_SEQUENCES.PRODUCT);
    const { combinations, ...fields } = values;
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(products).values({ ...fields, productId });
        if (combinations.length > 0) {
          await tx
            .insert(productCombinations)
            .values(combinationValues(productId, combinations));
        }
      });
    } catch (error) {
      throw this.duplicateOr(error, values.seName);
    }
    return (await this.findById(productId)) as Product;
  }

  /**
   * Replaces everything an administrator sets; null when there is no such
   * product. A null `published` or stock keeps the stored value, and a
   * combination with a null stock keeps its stored stock. The product is
   * locked while it is rewritten, and stock is never written back from an
   * earlier read, so orders taking stock meanwhile are never lost.
   * @throws DuplicateSeNameError when another product uses the seName.
   * @throws ProductIntegrityError when the product breaks its integrity rules.
   */
  async replace(
    productId: number,
    replacement: ProductReplacement,
  ): Promise<Product | null> {
    try {
      const saved = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(products)
          .where(and(eq(products.productId, productId), NOT_DELETED))
          .for('update');
        if (!row) return false;
        const [stored] = await this.hydrate(tx, [row]);
        const input = prepare(withStoredValues(replacement, stored));
        const { combinations, ...fields } = input;
        await tx
          .update(products)
          .set({
            ...fields,
            published: replacement.published ?? undefined,
            stockQuantity: replacement.stockQuantity ?? undefined,
          })
          .where(eq(products.productId, productId));

        const keepStock = new Set(
          replacement.combinations
            .filter((combination) => combination.stockQuantity === null)
            .map((combination) => attributeValueKey(combination.attributes)),
        );
        const keys = combinations.map(
          (combination) => combination.attributesKey,
        );
        await tx.delete(productCombinations).where(
          and(
            eq(productCombinations.productId, productId),
            keys.length > 0
              ? sql`${productCombinations.attributesKey} not in (${sql.join(
                  keys.map((key) => sql`${key}`),
                  sql`, `,
                )})`
              : undefined,
          ),
        );
        for (const [index, values] of combinationValues(
          productId,
          combinations,
        ).entries()) {
          const { stockQuantity, ...rest } = values;
          await tx
            .insert(productCombinations)
            .values(values)
            .onConflictDoUpdate({
              target: [
                productCombinations.productId,
                productCombinations.attributesKey,
              ],
              set: keepStock.has(keys[index])
                ? rest
                : { ...rest, stockQuantity },
            });
        }
        return true;
      });
      return saved ? await this.findById(productId) : null;
    } catch (error) {
      throw this.duplicateOr(error, replacement.seName);
    }
  }

  /** Publishes or hides the product; null when there is no such product. */
  async setPublished(
    productId: number,
    published: boolean,
  ): Promise<Product | null> {
    const updated = await this.db
      .update(products)
      .set({ published })
      .where(and(eq(products.productId, productId), NOT_DELETED))
      .returning({ productId: products.productId });
    return updated.length > 0 ? this.findById(productId) : null;
  }

  /**
   * Sets the stock of the product, or of its combination with these values
   * (`attributesKey`, as `attributeValueKey` builds it). Null when there is
   * no such product or combination.
   */
  async setStock(
    productId: number,
    attributesKey: string | null,
    stockQuantity: number,
  ): Promise<Product | null> {
    if (attributesKey === null) {
      const updated = await this.db
        .update(products)
        .set({ stockQuantity })
        .where(and(eq(products.productId, productId), NOT_DELETED))
        .returning({ productId: products.productId });
      return updated.length > 0 ? this.findById(productId) : null;
    }
    const updated = await this.db
      .update(productCombinations)
      .set({ stockQuantity })
      .where(
        and(
          eq(productCombinations.productId, productId),
          eq(productCombinations.attributesKey, attributesKey),
          sql`exists (select 1 from ${products} where ${products.productId} = ${productId} and ${NOT_DELETED})`,
        ),
      )
      .returning({ id: productCombinations.id });
    return updated.length > 0 ? this.findById(productId) : null;
  }

  /**
   * Takes `quantity` from the stock of a published product: its own stock
   * when `stockKey` is null, else the stock of its combination with that
   * `attributesKey`. Only when there is that much: false, changing nothing,
   * when there is not (or no such product or combination), so stock never
   * goes below zero however many orders race for it.
   */
  async reserveStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
    executor: Executor = this.db,
  ): Promise<boolean> {
    if (stockKey === null) {
      const taken = await executor
        .update(products)
        .set({ stockQuantity: sql`${products.stockQuantity} - ${quantity}` })
        .where(
          and(
            eq(products.productId, productId),
            VISIBLE_PRODUCT,
            gte(products.stockQuantity, quantity),
          ),
        )
        .returning({ productId: products.productId });
      return taken.length > 0;
    }
    const taken = await executor
      .update(productCombinations)
      .set({
        stockQuantity: sql`${productCombinations.stockQuantity} - ${quantity}`,
      })
      .where(
        and(
          eq(productCombinations.productId, productId),
          eq(productCombinations.attributesKey, stockKey),
          gte(productCombinations.stockQuantity, quantity),
          sql`exists (select 1 from ${products} where ${products.productId} = ${productId} and ${VISIBLE_PRODUCT})`,
        ),
      )
      .returning({ id: productCombinations.id });
    return taken.length > 0;
  }

  /**
   * Puts `quantity` back into the stock `reserveStock` took it from, e.g. for
   * a cancelled order. Hidden and deleted products get it back too; a
   * combination that no longer exists does not.
   */
  async releaseStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
    executor: Executor = this.db,
  ): Promise<void> {
    if (stockKey === null) {
      await executor
        .update(products)
        .set({ stockQuantity: sql`${products.stockQuantity} + ${quantity}` })
        .where(eq(products.productId, productId));
      return;
    }
    await executor
      .update(productCombinations)
      .set({
        stockQuantity: sql`${productCombinations.stockQuantity} + ${quantity}`,
      })
      .where(
        and(
          eq(productCombinations.productId, productId),
          eq(productCombinations.attributesKey, stockKey),
        ),
      );
  }

  /** Soft-deletes the product; false when there is no such product. */
  async softDelete(productId: number): Promise<boolean> {
    const deleted = await this.db
      .update(products)
      .set({ deleted: true })
      .where(and(eq(products.productId, productId), NOT_DELETED))
      .returning({ productId: products.productId });
    return deleted.length > 0;
  }

  /** Takes a deleted category off every product. */
  async removeCategory(categoryId: number): Promise<void> {
    await this.db
      .update(products)
      .set({
        categoryIds: sql`array_remove(${products.categoryIds}, ${categoryId})`,
      })
      .where(arrayContains(products.categoryIds, [categoryId]));
  }

  /** Takes a deleted brand off every product. */
  async removeManufacturer(manufacturerId: number): Promise<void> {
    await this.db
      .update(products)
      .set({
        manufacturerIds: sql`array_remove(${products.manufacturerIds}, ${manufacturerId})`,
      })
      .where(arrayContains(products.manufacturerIds, [manufacturerId]));
  }

  /** The products passing `where`, with their combinations. */
  private async load(
    where: SQL,
    order: SQL[] = [asc(products.productId)],
    offset = 0,
    limit?: number,
  ): Promise<Product[]> {
    const query = this.db
      .select()
      .from(products)
      .where(where)
      .orderBy(...order)
      .offset(offset);
    const rows = await (limit === undefined ? query : query.limit(limit));
    return this.hydrate(this.db, rows);
  }

  /** Adds each product's combinations, in their stored order. */
  private async hydrate(
    executor: Executor,
    rows: ProductRow[],
  ): Promise<Product[]> {
    if (rows.length === 0) return [];
    const combinations = await executor
      .select()
      .from(productCombinations)
      .where(
        inArray(
          productCombinations.productId,
          rows.map((row) => row.productId),
        ),
      )
      .orderBy(asc(productCombinations.position), asc(productCombinations.id));
    return rows.map((row) =>
      toProduct(
        row,
        combinations
          .filter((combination) => combination.productId === row.productId)
          .map(toCombination),
      ),
    );
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, PRODUCT_SE_NAME_UNIQUE)
      ? new DuplicateSeNameError(seName)
      : error;
  }
}

/** The filters of the admin product list and export. */
function adminFilter(query: AdminProductQuery): SQL {
  const conditions: (SQL | undefined)[] = [NOT_DELETED];
  if (query.text) {
    const contains = containsPattern(query.text);
    conditions.push(
      or(
        ilike(products.name, contains),
        ilike(products.sku, contains),
        ilike(products.seName, contains),
      ),
    );
  }
  if (query.categoryId !== undefined) {
    conditions.push(arrayContains(products.categoryIds, [query.categoryId]));
  }
  if (query.manufacturerId !== undefined) {
    conditions.push(
      arrayContains(products.manufacturerIds, [query.manufacturerId]),
    );
  }
  if (query.published !== undefined) {
    conditions.push(eq(products.published, query.published));
  }
  return and(...conditions) as SQL;
}
