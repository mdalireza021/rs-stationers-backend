import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogAttributeOptions as options,
  catalogProductCategories as productCategories,
  catalogProductMedia as media,
  catalogProducts as products,
  catalogProductVariantAxes as axes,
  catalogProductVariants as variants,
  catalogVariantAttributeValues as values,
  type CatalogProductType,
} from '../../database/schema/product-catalog.js';
import type { Executor } from '../attributes/attribute.repository.js';

export type VariantRow = typeof variants.$inferSelect;
export type VariantInsert = typeof variants.$inferInsert;
export type MediaRow = typeof media.$inferSelect;
export type MediaInsert = typeof media.$inferInsert;

export interface ProductRef {
  id: string;
  code: number;
  slug: string;
  productType: CatalogProductType;
}

export interface AxisRow {
  position: number;
  attribute: typeof definitions.$inferSelect;
}

export interface ValueRow {
  variantId: string;
  attributeId: string;
  optionId: string;
  attributeCode: number;
  attributeName: string;
  optionCode: number;
  value: string;
  swatchHex: string | null;
}

export type VariantWithValues = VariantRow & { values: ValueRow[] };

/** Products' variant axes, variants, their values and pictures. */
@Injectable()
export class VariantsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * A product that is not deleted. `lock` makes every change to one product's
   * variants run one after the other.
   */
  async product(
    code: number,
    executor: Executor = this.db,
    lock = false,
  ): Promise<ProductRef | undefined> {
    const query = executor
      .select({
        id: products.id,
        code: products.code,
        slug: products.slug,
        productType: products.productType,
      })
      .from(products)
      .where(and(eq(products.code, code), isNull(products.deletedAt)));
    const [row] = await (lock ? query.for('no key update') : query);
    return row;
  }

  async categoryIds(productId: string, executor: Executor): Promise<string[]> {
    const rows = await executor
      .select({ id: productCategories.categoryId })
      .from(productCategories)
      .where(eq(productCategories.productId, productId));
    return rows.map((row) => row.id);
  }

  async axes(
    productId: string,
    executor: Executor = this.db,
  ): Promise<AxisRow[]> {
    return executor
      .select({ position: axes.position, attribute: definitions })
      .from(axes)
      .innerJoin(definitions, eq(definitions.id, axes.attributeId))
      .where(eq(axes.productId, productId))
      .orderBy(asc(axes.position), asc(definitions.code));
  }

  async saveAxis(
    productId: string,
    attributeId: string,
    position: number,
    executor: Executor,
  ): Promise<void> {
    await executor
      .insert(axes)
      .values({ productId, attributeId, position })
      .onConflictDoUpdate({
        target: [axes.productId, axes.attributeId],
        set: { position },
      });
  }

  /** Only when no live variant has a value on it; deleted ones lose theirs. */
  async removeAxis(
    productId: string,
    attributeId: string,
    executor: Executor,
  ): Promise<void> {
    await executor
      .delete(values)
      .where(
        and(
          eq(values.productId, productId),
          eq(values.attributeId, attributeId),
        ),
      );
    await executor
      .delete(axes)
      .where(
        and(eq(axes.productId, productId), eq(axes.attributeId, attributeId)),
      );
  }

  /** The variants that are not deleted, in order, with their values. */
  async list(
    productId: string,
    executor: Executor = this.db,
  ): Promise<VariantWithValues[]> {
    const rows = await executor
      .select()
      .from(variants)
      .where(and(eq(variants.productId, productId), isNull(variants.deletedAt)))
      .orderBy(asc(variants.position), asc(variants.code));
    if (rows.length === 0) return [];
    const found = await executor
      .select({
        variantId: values.variantId,
        attributeId: values.attributeId,
        optionId: values.optionId,
        attributeCode: definitions.code,
        attributeName: definitions.name,
        optionCode: options.code,
        value: options.value,
        swatchHex: options.swatchHex,
      })
      .from(values)
      .innerJoin(definitions, eq(definitions.id, values.attributeId))
      .innerJoin(options, eq(options.id, values.optionId))
      .innerJoin(
        axes,
        and(
          eq(axes.productId, values.productId),
          eq(axes.attributeId, values.attributeId),
        ),
      )
      .where(
        inArray(
          values.variantId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(asc(axes.position), asc(definitions.code));
    return rows.map((row) => ({
      ...row,
      values: found.filter((value) => value.variantId === row.id),
    }));
  }

  /** The given SKUs that any variant has, deleted ones included, upper case. */
  async takenSkus(skus: string[]): Promise<Set<string>> {
    if (skus.length === 0) return new Set();
    const rows = await this.db
      .select({ sku: sql<string>`upper(${variants.sku})` })
      .from(variants)
      .where(
        inArray(
          sql`upper(${variants.sku})`,
          skus.map((sku) => sku.toUpperCase()),
        ),
      );
    return new Set(rows.map((row) => row.sku));
  }

  async insert(row: VariantInsert, executor: Executor): Promise<string> {
    const [inserted] = await executor
      .insert(variants)
      .values(row)
      .returning({ id: variants.id });
    return inserted.id;
  }

  async update(
    id: string,
    change: Partial<VariantInsert>,
    executor: Executor,
  ): Promise<void> {
    await executor.update(variants).set(change).where(eq(variants.id, id));
  }

  async clearDefault(productId: string, executor: Executor): Promise<void> {
    await executor
      .update(variants)
      .set({ isDefault: false })
      .where(
        and(eq(variants.productId, productId), eq(variants.isDefault, true)),
      );
  }

  async addValues(
    rows: (typeof values.$inferInsert)[],
    executor: Executor,
  ): Promise<void> {
    if (rows.length > 0) await executor.insert(values).values(rows);
  }

  async removeValues(variantId: string, executor: Executor): Promise<void> {
    await executor.delete(values).where(eq(values.variantId, variantId));
  }

  /** A variant's pictures, in order. */
  async images(
    variantId: string,
    executor: Executor = this.db,
  ): Promise<MediaRow[]> {
    return executor
      .select()
      .from(media)
      .where(eq(media.variantId, variantId))
      .orderBy(asc(media.displayOrder), asc(media.code));
  }

  async insertImage(row: MediaInsert, executor: Executor): Promise<void> {
    await executor.insert(media).values(row);
  }

  async updateImage(
    id: string,
    change: Partial<MediaInsert>,
    executor: Executor,
  ): Promise<void> {
    await executor.update(media).set(change).where(eq(media.id, id));
  }

  async clearPrimaryImage(
    variantId: string,
    executor: Executor,
  ): Promise<void> {
    await executor
      .update(media)
      .set({ isPrimary: false })
      .where(and(eq(media.variantId, variantId), eq(media.isPrimary, true)));
  }

  async deleteImage(id: string, executor: Executor): Promise<void> {
    await executor.delete(media).where(eq(media.id, id));
  }
}
