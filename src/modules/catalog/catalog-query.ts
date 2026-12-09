import {
  and,
  arrayContains,
  arrayOverlaps,
  asc,
  desc,
  eq,
  gte,
  lte,
  type SQL,
  sql,
} from 'drizzle-orm';
import { products } from '../../database/schema/catalog.js';

/** How a product list is sorted; the values are nopCommerce's. */
export enum ProductSorting {
  /** The store's own order (`displayOrder`); relevance for a search. */
  Position = 0,
  NameAsc = 5,
  NameDesc = 6,
  PriceAsc = 10,
  PriceDesc = 11,
  CreatedOn = 15,
}

/** Which products a list is about: a category, a brand, a search, ... */
export interface CatalogScope {
  /** Products in any of these categories. */
  categoryIds?: readonly number[];
  /** Products of this brand. */
  manufacturerId?: number;
  /** Products matching these words (full-text search). */
  text?: string;
  /** Featured products only. */
  showOnHomepage?: boolean;
}

/** Products listed must have one of these values of a specification. */
export interface SpecificationFilter {
  name: string;
  values: string[];
}

/** Filters the customer picked to narrow a list. */
export interface CatalogFilters {
  /** Any of these brands. */
  manufacturerIds?: readonly number[];
  /** Base price from, in Taka. */
  priceMin?: number;
  /** Base price up to, in Taka. */
  priceMax?: number;
  /** Every specification here, with any of its values. */
  specifications?: readonly SpecificationFilter[];
}

/** What a list can still be narrowed by, over its whole scope. */
export interface CatalogFilterOptions {
  priceRange: { min: number; max: number } | null;
  manufacturerIds: number[];
  specifications: SpecificationFilter[];
}

/** Products customers may see. */
export const VISIBLE_PRODUCT: SQL = and(
  eq(products.published, true),
  eq(products.deleted, false),
) as SQL;

/**
 * The words of a search, as a tsquery matching products that have any of
 * them (ranked by how many and how well), or null when there are none.
 */
function searchQuery(text: string): SQL | null {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!words) return null;
  return sql`to_tsquery('simple', ${[...new Set(words)].join(' | ')})`;
}

/**
 * The condition for the visible products in `scope` that pass `filters`.
 * Several values of one specification widen the list (or); several
 * specifications narrow it (and), as in nopCommerce.
 */
export function catalogFilter(
  scope: CatalogScope,
  filters: CatalogFilters = {},
): SQL {
  const conditions: (SQL | undefined)[] = [VISIBLE_PRODUCT];

  if (scope.text !== undefined) {
    const query = searchQuery(scope.text);
    conditions.push(
      query ? sql`${products.searchVector} @@ ${query}` : sql`false`,
    );
  }
  if (scope.categoryIds) {
    conditions.push(
      scope.categoryIds.length > 0
        ? arrayOverlaps(products.categoryIds, [...scope.categoryIds])
        : sql`false`,
    );
  }
  if (scope.manufacturerId !== undefined) {
    conditions.push(
      arrayContains(products.manufacturerIds, [scope.manufacturerId]),
    );
  }
  if (scope.showOnHomepage) conditions.push(eq(products.showOnHomepage, true));

  if (filters.manufacturerIds && filters.manufacturerIds.length > 0) {
    conditions.push(
      arrayOverlaps(products.manufacturerIds, [...filters.manufacturerIds]),
    );
  }
  if (filters.priceMin !== undefined) {
    conditions.push(gte(products.price, filters.priceMin));
  }
  if (filters.priceMax !== undefined) {
    conditions.push(lte(products.price, filters.priceMax));
  }
  for (const specification of filters.specifications ?? []) {
    conditions.push(
      sql`exists (
        select 1 from jsonb_array_elements(${products.specifications}) as spec
        where spec->>'name' = ${specification.name}
          and spec->>'value' in (${sql.join(
            specification.values.map((value) => sql`${value}`),
            sql`, `,
          )})
      )`,
    );
  }
  return and(...conditions) as SQL;
}

/**
 * The sort for a product list. Ties are broken by id, so pages never skip
 * or repeat a product. A search in the store's order is by relevance.
 */
export function catalogSort(
  sorting: ProductSorting,
  searchText?: string,
): SQL[] {
  switch (sorting) {
    case ProductSorting.NameAsc:
      return [asc(products.name), asc(products.productId)];
    case ProductSorting.NameDesc:
      return [desc(products.name), asc(products.productId)];
    case ProductSorting.PriceAsc:
      return [asc(products.price), asc(products.productId)];
    case ProductSorting.PriceDesc:
      return [desc(products.price), asc(products.productId)];
    case ProductSorting.CreatedOn:
      return [desc(products.createdAt), desc(products.productId)];
    case ProductSorting.Position: {
      const query = searchText === undefined ? null : searchQuery(searchText);
      return query
        ? [
            sql`ts_rank(${products.searchVector}, ${query}) desc`,
            asc(products.displayOrder),
            asc(products.productId),
          ]
        : [
            asc(products.displayOrder),
            asc(products.name),
            asc(products.productId),
          ];
    }
  }
}
