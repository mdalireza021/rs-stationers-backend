import type { QueryFilter, SortOrder } from 'mongoose';
import type { Product } from './schemas/product.schema.js';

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
  /** Products matching these words (MongoDB text search). */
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

/** Products customers may see. Products stored before `deleted` existed count as not deleted. */
export const VISIBLE_PRODUCT: QueryFilter<Product> = {
  published: true,
  deleted: { $ne: true },
};

/**
 * The MongoDB filter for the visible products in `scope` that pass
 * `filters`. Several values of one specification widen the list (or); several
 * specifications narrow it (and), as in nopCommerce.
 */
export function catalogFilter(
  scope: CatalogScope,
  filters: CatalogFilters = {},
): QueryFilter<Product> {
  const conditions: QueryFilter<Product>[] = [VISIBLE_PRODUCT];

  if (scope.categoryIds) {
    conditions.push({ categoryIds: { $in: [...scope.categoryIds] } });
  }
  if (scope.manufacturerId !== undefined) {
    conditions.push({ manufacturerIds: scope.manufacturerId });
  }
  if (scope.showOnHomepage) conditions.push({ showOnHomepage: true });

  if (filters.manufacturerIds && filters.manufacturerIds.length > 0) {
    conditions.push({ manufacturerIds: { $in: [...filters.manufacturerIds] } });
  }
  if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
    conditions.push({
      price: {
        ...(filters.priceMin !== undefined && { $gte: filters.priceMin }),
        ...(filters.priceMax !== undefined && { $lte: filters.priceMax }),
      },
    });
  }
  for (const specification of filters.specifications ?? []) {
    conditions.push({
      specifications: {
        $elemMatch: {
          name: specification.name,
          value: { $in: specification.values },
        },
      },
    });
  }

  // `$text` must be at the top level of the query.
  return scope.text
    ? { $text: { $search: scope.text }, $and: conditions }
    : { $and: conditions };
}

/**
 * The sort for a product list. Ties are broken by id, so pages never skip
 * or repeat a product. A search in the store's order is by relevance.
 */
export function catalogSort(
  sorting: ProductSorting,
  isSearch = false,
): Record<string, SortOrder | { $meta: 'textScore' }> {
  switch (sorting) {
    case ProductSorting.NameAsc:
      return { name: 1, productId: 1 };
    case ProductSorting.NameDesc:
      return { name: -1, productId: 1 };
    case ProductSorting.PriceAsc:
      return { price: 1, productId: 1 };
    case ProductSorting.PriceDesc:
      return { price: -1, productId: 1 };
    case ProductSorting.CreatedOn:
      return { createdAt: -1, productId: -1 };
    case ProductSorting.Position:
      return isSearch
        ? { score: { $meta: 'textScore' }, displayOrder: 1, productId: 1 }
        : { displayOrder: 1, name: 1, productId: 1 };
  }
}
