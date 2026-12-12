import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  max,
  min,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { prefixPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogAttributeOptions as options,
  catalogBrands as brands,
  catalogCategories as categories,
  catalogCategoryAttributes as categoryAttributes,
  catalogInventoryLevels as levels,
  catalogInventoryLocations as locations,
  catalogInventoryMovements as movements,
  catalogProductAttributeValues as specifications,
  catalogProductCategories as productCategories,
  catalogProductMedia as media,
  catalogProducts as products,
  catalogProductSlugHistory as slugHistory,
  catalogProductVariantAxes as axes,
  catalogProductVariants as variants,
  catalogVariantAttributeValues as variantValues,
  catalogVariantPrices as prices,
  type CatalogInputType,
} from '../../database/schema/product-catalog.js';
import { widgetZoneProducts as zoneProducts } from '../../database/schema/widget-zone.js';
import type { StockLevel } from '../inventory/stock-status.js';
import {
  effectivePriceSql,
  type PriceInput,
} from '../variant-pricing/effective-price.js';

/** How far back sales count towards popularity. */
const POPULARITY_DAYS = 90;

export type ProductRow = typeof products.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type BrandRow = typeof brands.$inferSelect;
export type MediaRow = typeof media.$inferSelect;

/** A variant customers may buy: active, priced. The cost is never read. */
export interface SellableRow {
  variantId: string;
  variantCode: number;
  productId: string;
  sku: string;
  isDefault: boolean;
  minQuantity: number;
  maxQuantity: number;
  price: PriceInput & { currency: string };
  level: StockLevel | null;
}

export interface AttributeFilter {
  attributeId: string;
  inputType: CatalogInputType;
  isVariantOption: boolean;
  /** Option codes, numbers or booleans, by the type. */
  values: string[];
}

export interface ProductCriteria {
  search?: string;
  /** Products in any of these categories. */
  categoryIds?: string[];
  brandCodes?: number[];
  priceMin?: string;
  priceMax?: string;
  inStock?: boolean;
  attributes?: AttributeFilter[];
  featured?: boolean;
  soldOnly?: boolean;
  /** Only products of this widget zone (its public id), shown with the `zone` sort. */
  zoneId?: number;
}

export type ProductSort =
  | 'position'
  | 'relevance'
  | 'newest'
  | 'priceAsc'
  | 'priceDesc'
  | 'popularity'
  /** The order of a widget zone's list; needs `criteria.zoneId`. */
  | 'zone';

const SELLABLE = and(
  eq(variants.status, 'ACTIVE'),
  isNull(variants.deletedAt),
) as SQL;

const VISIBLE = and(
  eq(products.status, 'ACTIVE'),
  isNull(products.deletedAt),
) as SQL;

const AT_DEFAULT_LOCATION = and(
  eq(levels.variantId, variants.id),
  eq(
    levels.locationId,
    sql`(select ${locations.id} from ${locations} where ${locations.isDefault})`,
  ),
) as SQL;

const AVAILABLE = sql`coalesce(${levels.availableQty}, 0)`;

/** Words of a search, each matched from its start; all must be there. */
function textQuery(search: string): SQL | null {
  const words = search.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu);
  if (!words) return null;
  const query = [...new Set(words)].map((word) => `${word}:*`).join(' & ');
  return sql`to_tsquery('simple', ${query})`;
}

/** Everything the storefront reads. Only visible rows leave here. */
@Injectable()
export class StorefrontRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** One page of product row ids, in order, and how many match. */
  async search(
    criteria: ProductCriteria,
    sort: ProductSort,
    page: { limit: number; offset: number },
    at: Date,
  ): Promise<{ ids: string[]; total: number }> {
    const offer = this.offer(at);
    const sold = this.sold(at);
    const where = and(
      this.matching(criteria, at),
      criteria.soldOnly ? gt(sold.units, 0) : undefined,
    );
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ id: products.id })
        .from(products)
        .innerJoin(offer, eq(offer.productId, products.id))
        .leftJoin(sold, eq(sold.productId, products.id))
        .where(where)
        .orderBy(
          ...this.order(
            sort,
            criteria.search,
            offer.price,
            sold.units,
            criteria.zoneId,
          ),
          asc(products.code),
        )
        .limit(page.limit)
        .offset(page.offset),
      this.db
        .select({ total: count() })
        .from(products)
        .innerJoin(offer, eq(offer.productId, products.id))
        .leftJoin(sold, eq(sold.productId, products.id))
        .where(where),
    ]);
    return { ids: rows.map((row) => row.id), total };
  }

  /**
   * Other products sharing a category or the brand: those of the same primary
   * category first, then the same brand, then what is in stock.
   */
  async related(
    product: ProductRow,
    categoryIds: string[],
    primaryCategoryId: string | undefined,
    limit: number,
    at: Date,
  ): Promise<string[]> {
    const inCategory = (ids: string[]): SQL =>
      ids.length === 0
        ? sql`false`
        : exists(
            this.db
              .select({ one: sql`1` })
              .from(productCategories)
              .where(
                and(
                  eq(productCategories.productId, products.id),
                  inArray(productCategories.categoryId, ids),
                ),
              ),
          );
    const sameBrand = product.brandId
      ? eq(products.brandId, product.brandId)
      : sql`false`;
    const offer = this.offer(at);
    const sold = this.sold(at);
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .innerJoin(offer, eq(offer.productId, products.id))
      .leftJoin(sold, eq(sold.productId, products.id))
      .where(
        and(
          VISIBLE,
          ne(products.id, product.id),
          or(inCategory(categoryIds), sameBrand),
        ),
      )
      .orderBy(
        desc(
          sql`coalesce(${inCategory(primaryCategoryId ? [primaryCategoryId] : [])}, false)`,
        ),
        desc(sql`coalesce(${sameBrand}, false)`),
        desc(this.variantExists(sql`${AVAILABLE} > 0`)),
        desc(sql`coalesce(${sold.units}, 0)`),
        asc(products.displayOrder),
        asc(products.code),
      )
      .limit(limit);
    return rows.map((row) => row.id);
  }

  /** The visible products with these ids, in no particular order. */
  async products(ids: string[]): Promise<ProductRow[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(products)
      .where(and(VISIBLE, inArray(products.id, ids)));
  }

  /** By the current slug or a former one. */
  async productBySlug(slug: string): Promise<ProductRow | undefined> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(
        and(
          VISIBLE,
          or(
            eq(products.slug, slug),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(slugHistory)
                .where(
                  and(
                    eq(slugHistory.productId, products.id),
                    eq(slugHistory.slug, slug),
                  ),
                ),
            ),
          ),
        ),
      )
      .orderBy(desc(sql`${products.slug} = ${slug}`))
      .limit(1);
    return row;
  }

  async sellable(productIds: string[]): Promise<SellableRow[]> {
    if (productIds.length === 0) return [];
    return this.sellableWhere(inArray(variants.productId, productIds));
  }

  /** The buyable variants among these codes, with their products. */
  async sellableByCode(codes: number[]) {
    if (codes.length === 0) return [];
    const rows = await this.sellableWhere(inArray(variants.code, codes));
    const found = await this.products(rows.map((row) => row.productId));
    return rows.flatMap((row) => {
      const product = found.find((p) => p.id === row.productId);
      return product ? [{ ...row, product }] : [];
    });
  }

  async media(productIds: string[]): Promise<MediaRow[]> {
    if (productIds.length === 0) return [];
    return this.db
      .select()
      .from(media)
      .where(inArray(media.productId, productIds))
      .orderBy(desc(media.isPrimary), asc(media.displayOrder), asc(media.code));
  }

  /** The active brands among these row ids; all active ones without. */
  async brands(ids?: string[]): Promise<BrandRow[]> {
    if (ids?.length === 0) return [];
    return this.db
      .select()
      .from(brands)
      .where(
        and(
          eq(brands.status, 'ACTIVE'),
          isNull(brands.deletedAt),
          ids ? inArray(brands.id, ids) : undefined,
        ),
      )
      .orderBy(asc(brands.displayOrder), asc(brands.name), asc(brands.code));
  }

  /** Every category that is not deleted, in display order. */
  async categories(): Promise<CategoryRow[]> {
    return this.db
      .select()
      .from(categories)
      .where(isNull(categories.deletedAt))
      .orderBy(
        asc(categories.displayOrder),
        asc(categories.name),
        asc(categories.code),
      );
  }

  async categoryLinks(productIds: string[]) {
    return this.db
      .select()
      .from(productCategories)
      .where(inArray(productCategories.productId, productIds))
      .orderBy(desc(productCategories.isPrimary));
  }

  /** A product's specification values, in display order. */
  async specifications(productId: string) {
    return this.db
      .select({
        key: definitions.key,
        name: definitions.name,
        unit: definitions.unit,
        option: options.value,
        text: specifications.valueText,
        number: specifications.valueNumber,
        boolean: specifications.valueBoolean,
      })
      .from(specifications)
      .innerJoin(definitions, eq(definitions.id, specifications.attributeId))
      .leftJoin(options, eq(options.id, specifications.optionId))
      .where(eq(specifications.productId, productId))
      .orderBy(
        asc(specifications.displayOrder),
        asc(definitions.code),
        asc(options.displayOrder),
        asc(options.code),
      );
  }

  /** The options of these variants, by axis. */
  async variantOptions(productId: string, variantIds: string[]) {
    return this.db
      .select({
        variantId: variantValues.variantId,
        attributeId: definitions.code,
        key: definitions.key,
        name: definitions.name,
        optionId: options.code,
        value: options.value,
        swatchHex: options.swatchHex,
        optionOrder: options.displayOrder,
      })
      .from(variantValues)
      .innerJoin(definitions, eq(definitions.id, variantValues.attributeId))
      .innerJoin(options, eq(options.id, variantValues.optionId))
      .innerJoin(
        axes,
        and(
          eq(axes.productId, variantValues.productId),
          eq(axes.attributeId, variantValues.attributeId),
        ),
      )
      .where(
        and(
          eq(variantValues.productId, productId),
          inArray(variantValues.variantId, variantIds),
        ),
      )
      .orderBy(asc(axes.position), asc(definitions.code));
  }

  async attributesByKey(keys: string[]) {
    return this.db
      .select()
      .from(definitions)
      .where(inArray(definitions.key, keys));
  }

  /** Which categories offer which attributes as filters. */
  async filterAssignments() {
    return this.db
      .select({
        categoryId: categoryAttributes.categoryId,
        isFilterable: categoryAttributes.isFilterable,
        displayOrder: categoryAttributes.displayOrder,
        attribute: definitions,
      })
      .from(categoryAttributes)
      .innerJoin(
        definitions,
        eq(definitions.id, categoryAttributes.attributeId),
      )
      .orderBy(
        asc(categoryAttributes.displayOrder),
        asc(definitions.name),
        asc(definitions.code),
      );
  }

  /** The filter choices among the products matching `criteria`. */
  async facets(criteria: ProductCriteria, attributeIds: string[], at: Date) {
    const offer = this.offer(at);
    const scope = this.db
      .select({ id: products.id })
      .from(products)
      .innerJoin(offer, eq(offer.productId, products.id))
      .where(this.matching(criteria, at));
    const price = effectivePriceSql({ at });
    const ids = attributeIds.length > 0 ? attributeIds : [null];
    const wanted = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const [priceRange, brandCounts, variantCounts, specCounts] =
      await Promise.all([
        this.db
          .select({ min: min(price), max: max(price) })
          .from(variants)
          .innerJoin(prices, eq(prices.variantId, variants.id))
          .where(and(SELLABLE, inArray(variants.productId, scope))),
        this.db
          .select({
            brandId: brands.code,
            name: brands.name,
            count: count(),
          })
          .from(products)
          .innerJoin(brands, eq(brands.id, products.brandId))
          .where(
            and(
              inArray(products.id, scope),
              eq(brands.status, 'ACTIVE'),
              isNull(brands.deletedAt),
            ),
          )
          .groupBy(brands.id)
          .orderBy(asc(brands.displayOrder), asc(brands.name)),
        this.db
          .select({
            attributeId: variantValues.attributeId,
            optionId: options.code,
            label: options.value,
            swatchHex: options.swatchHex,
            count: countDistinct(variantValues.productId),
          })
          .from(variantValues)
          .innerJoin(variants, eq(variants.id, variantValues.variantId))
          .innerJoin(prices, eq(prices.variantId, variants.id))
          .innerJoin(options, eq(options.id, variantValues.optionId))
          .where(
            and(
              SELLABLE,
              sql`${variantValues.attributeId} in (${wanted})`,
              inArray(variantValues.productId, scope),
            ),
          )
          .groupBy(variantValues.attributeId, options.id)
          .orderBy(asc(options.displayOrder), asc(options.code)),
        this.db
          .select({
            attributeId: specifications.attributeId,
            optionId: options.code,
            label: options.value,
            swatchHex: options.swatchHex,
            number: specifications.valueNumber,
            boolean: specifications.valueBoolean,
            count: countDistinct(specifications.productId),
          })
          .from(specifications)
          .leftJoin(options, eq(options.id, specifications.optionId))
          .where(
            and(
              sql`${specifications.attributeId} in (${wanted})`,
              isNull(specifications.valueText),
              inArray(specifications.productId, scope),
            ),
          )
          .groupBy(
            specifications.attributeId,
            options.id,
            specifications.valueNumber,
            specifications.valueBoolean,
          )
          .orderBy(
            asc(options.displayOrder),
            asc(options.code),
            asc(specifications.valueNumber),
            asc(specifications.valueBoolean),
          ),
      ]);
    return {
      priceRange: priceRange[0],
      brands: brandCounts,
      values: [
        ...variantCounts.map((row) => ({
          ...row,
          number: null,
          boolean: null,
        })),
        ...specCounts,
      ],
    };
  }

  private async sellableWhere(condition: SQL): Promise<SellableRow[]> {
    const rows = await this.db
      .select({
        variantId: variants.id,
        variantCode: variants.code,
        productId: variants.productId,
        sku: variants.sku,
        isDefault: variants.isDefault,
        minQuantity: variants.orderMinimumQuantity,
        maxQuantity: variants.orderMaximumQuantity,
        price: {
          regularPrice: prices.regularPrice,
          salePrice: prices.salePrice,
          saleStartAt: prices.saleStartAt,
          saleEndAt: prices.saleEndAt,
          currency: prices.currency,
        },
        level: {
          onHandQty: levels.onHandQty,
          reservedQty: levels.reservedQty,
          safetyStockQty: levels.safetyStockQty,
          lowStockThreshold: levels.lowStockThreshold,
          allowBackorder: levels.allowBackorder,
          backorderLimit: levels.backorderLimit,
        },
      })
      .from(variants)
      .innerJoin(prices, eq(prices.variantId, variants.id))
      .leftJoin(levels, AT_DEFAULT_LOCATION)
      .where(and(SELLABLE, condition))
      .orderBy(asc(variants.position), asc(variants.code));
    return rows;
  }

  /** Each product's cheapest price; products with nothing to sell drop out. */
  private offer(at: Date) {
    return this.db
      .select({
        productId: variants.productId,
        price: sql<string>`min(${effectivePriceSql({ at })})`.as('offer_price'),
      })
      .from(variants)
      .innerJoin(prices, eq(prices.variantId, variants.id))
      .where(SELLABLE)
      .groupBy(variants.productId)
      .as('offer');
  }

  /** Units dispatched per product lately. */
  private sold(at: Date) {
    const since = new Date(at.getTime() - POPULARITY_DAYS * 86_400_000);
    return this.db
      .select({
        productId: variants.productId,
        units: sql<number>`sum(-${movements.onHandDelta})`.as('sold_units'),
      })
      .from(movements)
      .innerJoin(variants, eq(variants.id, movements.variantId))
      .where(
        and(
          eq(movements.type, 'FULFILL'),
          sql`${movements.createdAt} > ${since.toISOString()}`,
        ),
      )
      .groupBy(variants.productId)
      .as('sold');
  }

  private variantExists(...conditions: (SQL | undefined)[]): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(variants)
        .innerJoin(prices, eq(prices.variantId, variants.id))
        .leftJoin(levels, AT_DEFAULT_LOCATION)
        .where(
          and(eq(variants.productId, products.id), SELLABLE, ...conditions),
        ),
    );
  }

  private matching(criteria: ProductCriteria, at: Date): SQL {
    const price = effectivePriceSql({ at });
    const attributes = criteria.attributes ?? [];
    // Price, stock and options must hold for one and the same variant.
    const ofVariant: SQL[] = [
      ...(criteria.priceMin ? [sql`${price} >= ${criteria.priceMin}`] : []),
      ...(criteria.priceMax ? [sql`${price} <= ${criteria.priceMax}`] : []),
      ...(criteria.inStock ? [sql`${AVAILABLE} > 0`] : []),
      ...attributes
        .filter((filter) => filter.isVariantOption)
        .map((filter) =>
          exists(
            this.db
              .select({ one: sql`1` })
              .from(variantValues)
              .innerJoin(options, eq(options.id, variantValues.optionId))
              .where(
                and(
                  eq(variantValues.variantId, variants.id),
                  eq(variantValues.attributeId, filter.attributeId),
                  inArray(options.code, filter.values.map(Number)),
                ),
              ),
          ),
        ),
    ];

    return and(
      VISIBLE,
      ofVariant.length > 0 ? this.variantExists(...ofVariant) : undefined,
      ...attributes
        .filter((filter) => !filter.isVariantOption)
        .map((filter) => this.hasSpecification(filter)),
      criteria.featured ? eq(products.showOnHomepage, true) : undefined,
      criteria.zoneId === undefined
        ? undefined
        : exists(
            this.db
              .select({ one: sql`1` })
              .from(zoneProducts)
              .where(
                and(
                  eq(zoneProducts.productId, products.id),
                  eq(zoneProducts.zoneId, criteria.zoneId),
                ),
              ),
          ),
      criteria.categoryIds
        ? exists(
            this.db
              .select({ one: sql`1` })
              .from(productCategories)
              .where(
                and(
                  eq(productCategories.productId, products.id),
                  inArray(productCategories.categoryId, criteria.categoryIds),
                ),
              ),
          )
        : undefined,
      criteria.brandCodes
        ? exists(
            this.db
              .select({ one: sql`1` })
              .from(brands)
              .where(
                and(
                  eq(brands.id, products.brandId),
                  eq(brands.status, 'ACTIVE'),
                  inArray(brands.code, criteria.brandCodes),
                ),
              ),
          )
        : undefined,
      criteria.search === undefined
        ? undefined
        : this.textMatch(criteria.search),
    ) as SQL;
  }

  private textMatch(search: string): SQL {
    const query = textQuery(search);
    return or(
      query ? sql`${products.searchVector} @@ ${query}` : undefined,
      this.variantExists(ilike(variants.sku, prefixPattern(search))),
    ) as SQL;
  }

  private hasSpecification(filter: AttributeFilter): SQL {
    const value =
      filter.inputType === 'BOOLEAN'
        ? inArray(
            specifications.valueBoolean,
            filter.values.map((v) => v === 'true'),
          )
        : filter.inputType === 'NUMBER'
          ? inArray(specifications.valueNumber, filter.values)
          : inArray(options.code, filter.values.map(Number));
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(specifications)
        .leftJoin(options, eq(options.id, specifications.optionId))
        .where(
          and(
            eq(specifications.productId, products.id),
            eq(specifications.attributeId, filter.attributeId),
            value,
          ),
        ),
    );
  }

  private order(
    sort: ProductSort,
    search: string | undefined,
    price: SQL.Aliased<string>,
    sold: SQL.Aliased<number>,
    zoneId?: number,
  ): SQL[] {
    const position = [asc(products.displayOrder), asc(products.name)];
    switch (sort) {
      case 'newest':
        return [desc(products.publishedAt)];
      case 'priceAsc':
        return [asc(price)];
      case 'priceDesc':
        return [desc(price)];
      case 'popularity':
        return [desc(sql`coalesce(${sold}, 0)`), ...position];
      case 'relevance': {
        const query = search === undefined ? null : textQuery(search);
        return query
          ? [desc(sql`ts_rank(${products.searchVector}, ${query})`)]
          : position;
      }
      case 'zone':
        return [
          asc(
            sql`(select ${zoneProducts.position} from ${zoneProducts} where ${zoneProducts.productId} = ${products.id} and ${zoneProducts.zoneId} = ${zoneId})`,
          ),
        ];
      case 'position':
        return position;
    }
  }
}
