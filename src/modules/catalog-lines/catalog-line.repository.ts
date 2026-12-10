import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogAttributeOptions as options,
  catalogInventoryLevels as levels,
  catalogInventoryLocations as locations,
  catalogProductMedia as media,
  catalogProducts as products,
  catalogProductVariantAxes as axes,
  catalogProductVariants as variants,
  catalogVariantAttributeValues as variantValues,
  catalogVariantPrices as prices,
} from '../../database/schema/product-catalog.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CatalogLine } from './catalog-line.js';

type Executor = Database | Transaction;

/**
 * Reads variants for the cart, checkout and orders, sold out and withdrawn
 * ones included, so their lines can say what is wrong. The cost price is
 * never selected.
 */
@Injectable()
export class CatalogLineRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** By row id, as cart lines keep them. */
  async byRowIds(
    ids: readonly string[],
    executor: Executor = this.db,
  ): Promise<CatalogLine[]> {
    if (ids.length === 0) return [];
    return this.load(inArray(variants.id, [...ids]), executor);
  }

  /** By public `VariantId`. */
  async byCodes(
    codes: readonly number[],
    executor: Executor = this.db,
  ): Promise<CatalogLine[]> {
    if (codes.length === 0) return [];
    return this.load(inArray(variants.code, [...codes]), executor);
  }

  /**
   * As `byCodes`, with the variants, their products and prices locked against
   * change until the commit, so what is read is what is sold.
   */
  async lockByCodes(
    codes: readonly number[],
    tx: Transaction,
  ): Promise<CatalogLine[]> {
    if (codes.length === 0) return [];
    await tx
      .select({ id: variants.id })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .innerJoin(prices, eq(prices.variantId, variants.id))
      .where(inArray(variants.code, [...codes]))
      .orderBy(asc(variants.id))
      .for('share');
    return this.byCodes(codes, tx);
  }

  private async load(
    condition: SQL,
    executor: Executor,
  ): Promise<CatalogLine[]> {
    const rows = await executor
      .select({
        variantRowId: variants.id,
        variantId: variants.code,
        sku: variants.sku,
        variantStatus: variants.status,
        variantDeletedAt: variants.deletedAt,
        minQuantity: variants.orderMinimumQuantity,
        maxQuantity: variants.orderMaximumQuantity,
        productRowId: products.id,
        productId: products.code,
        productName: products.name,
        productSlug: products.slug,
        productStatus: products.status,
        productDeletedAt: products.deletedAt,
        isFreeShipping: products.isFreeShipping,
        regularPrice: prices.regularPrice,
        salePrice: prices.salePrice,
        saleStartAt: prices.saleStartAt,
        saleEndAt: prices.saleEndAt,
        onHandQty: levels.onHandQty,
        reservedQty: levels.reservedQty,
        safetyStockQty: levels.safetyStockQty,
        lowStockThreshold: levels.lowStockThreshold,
        allowBackorder: levels.allowBackorder,
        backorderLimit: levels.backorderLimit,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(prices, eq(prices.variantId, variants.id))
      .leftJoin(
        levels,
        and(
          eq(levels.variantId, variants.id),
          inArray(
            levels.locationId,
            this.db
              .select({ id: locations.id })
              .from(locations)
              .where(eq(locations.isDefault, true)),
          ),
        ),
      )
      .where(condition);
    if (rows.length === 0) return [];

    const variantIds = rows.map((row) => row.variantRowId);
    const productIds = [...new Set(rows.map((row) => row.productRowId))];
    // One at a time: a transaction has a single connection.
    const values = await executor
      .select({
        variantId: variantValues.variantId,
        name: definitions.name,
        value: options.value,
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
      .where(inArray(variantValues.variantId, variantIds))
      .orderBy(asc(axes.position), asc(definitions.code));
    const pictures = await executor
      .select()
      .from(media)
      .where(inArray(media.productId, productIds))
      .orderBy(desc(media.isPrimary), asc(media.displayOrder), asc(media.code));

    return rows.map((row) => {
      const attributes = values
        .filter((value) => value.variantId === row.variantRowId)
        .map(({ name, value }) => ({ name, value }));
      const own = pictures.filter((p) => p.productId === row.productRowId);
      const picture =
        own.find((p) => p.variantId === row.variantRowId) ??
        own.find((p) => p.variantId === null);
      return {
        variantRowId: row.variantRowId,
        variantId: row.variantId,
        sku: row.sku,
        productId: row.productId,
        productName: row.productName,
        productSlug: row.productSlug,
        title: attributes.map((a) => a.value).join(' / ') || null,
        attributes,
        onSale:
          row.variantStatus === 'ACTIVE' &&
          row.variantDeletedAt === null &&
          row.productStatus === 'ACTIVE' &&
          row.productDeletedAt === null &&
          row.regularPrice !== null,
        isFreeShipping: row.isFreeShipping,
        picture: picture
          ? {
              id: picture.code,
              url: picture.url,
              thumbUrl: picture.thumbUrl,
              fullSizeUrl: picture.fullSizeUrl,
              altText: picture.altText,
              title: picture.title,
            }
          : null,
        price:
          row.regularPrice === null
            ? null
            : {
                regularPrice: row.regularPrice,
                salePrice: row.salePrice,
                saleStartAt: row.saleStartAt,
                saleEndAt: row.saleEndAt,
              },
        level:
          row.onHandQty === null
            ? null
            : {
                onHandQty: row.onHandQty,
                reservedQty: row.reservedQty!,
                safetyStockQty: row.safetyStockQty!,
                lowStockThreshold: row.lowStockThreshold,
                allowBackorder: row.allowBackorder!,
                backorderLimit: row.backorderLimit,
              },
        minQuantity: row.minQuantity,
        maxQuantity: row.maxQuantity,
      };
    });
  }
}
