import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogAttributeOptions as options,
  catalogProductAttributeValues as values,
  catalogVariantAttributeValues as variantValues,
  type CatalogAttributeScope,
  type CatalogInputType,
} from '../../database/schema/product-catalog.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';

export type AttributeRow = typeof definitions.$inferSelect;
export type OptionRow = typeof options.$inferSelect;
export type Executor = Database | Transaction;

export interface AttributeFilter extends PageRequest {
  search?: string;
  scope?: CatalogAttributeScope;
  inputType?: CatalogInputType;
  sortBy?: 'name' | 'key' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

/** Attribute definitions and their options. */
@Injectable()
export class AttributeRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async page(filter: AttributeFilter): Promise<Page<AttributeRow>> {
    const pattern = filter.search ? containsPattern(filter.search) : undefined;
    const where = and(
      pattern
        ? or(ilike(definitions.name, pattern), ilike(definitions.key, pattern))
        : undefined,
      filter.scope ? eq(definitions.scope, filter.scope) : undefined,
      filter.inputType
        ? eq(definitions.inputType, filter.inputType)
        : undefined,
    );
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(definitions)
        .where(where)
        .orderBy(
          (filter.sortOrder === 'desc' ? desc : asc)(
            definitions[filter.sortBy ?? 'name'],
          ),
          asc(definitions.code),
        )
        .limit(filter.pageSize)
        .offset(skipOf(filter)),
      this.db.select({ value: count() }).from(definitions).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /** `lock` holds the row until the transaction ends, values included. */
  async findByCode(
    code: number,
    executor: Executor = this.db,
    lock = false,
  ): Promise<AttributeRow | undefined> {
    const query = executor
      .select()
      .from(definitions)
      .where(eq(definitions.code, code));
    const [row] = await (lock ? query.for('update') : query);
    return row;
  }

  async insert(
    row: typeof definitions.$inferInsert,
    executor: Executor,
  ): Promise<AttributeRow> {
    const [inserted] = await executor
      .insert(definitions)
      .values(row)
      .returning();
    return inserted;
  }

  async update(
    id: string,
    change: { name: string; unit: string | null },
    executor: Executor,
  ): Promise<void> {
    await executor
      .update(definitions)
      .set(change)
      .where(eq(definitions.id, id));
  }

  /** Whether any product or variant stores a value of the attribute. */
  async hasValues(id: string, executor: Executor): Promise<boolean> {
    const specification = await executor
      .select({ id: values.attributeId })
      .from(values)
      .where(eq(values.attributeId, id))
      .limit(1);
    if (specification.length > 0) return true;
    const variant = await executor
      .select({ id: variantValues.attributeId })
      .from(variantValues)
      .where(eq(variantValues.attributeId, id))
      .limit(1);
    return variant.length > 0;
  }

  /** Deletes the attribute with its options; foreign keys refuse a used one. */
  async delete(id: string, executor: Executor): Promise<void> {
    await executor.delete(options).where(eq(options.attributeId, id));
    await executor.delete(definitions).where(eq(definitions.id, id));
  }

  async optionsOf(
    attributeIds: string[],
    executor: Executor = this.db,
  ): Promise<OptionRow[]> {
    if (attributeIds.length === 0) return [];
    return executor
      .select()
      .from(options)
      .where(inArray(options.attributeId, attributeIds))
      .orderBy(asc(options.displayOrder), asc(options.code));
  }

  async insertOptions(
    rows: (typeof options.$inferInsert)[],
    executor: Executor = this.db,
  ): Promise<void> {
    if (rows.length > 0) await executor.insert(options).values(rows);
  }

  /** False when the attribute has no such option. */
  async updateOption(
    attributeId: string,
    code: number,
    change: {
      value: string;
      swatchHex: string | null;
      displayOrder: number;
    },
  ): Promise<boolean> {
    const rows = await this.db
      .update(options)
      .set(change)
      .where(and(eq(options.attributeId, attributeId), eq(options.code, code)))
      .returning({ id: options.id });
    return rows.length > 0;
  }

  async deleteOption(attributeId: string, code: number): Promise<boolean> {
    const rows = await this.db
      .delete(options)
      .where(and(eq(options.attributeId, attributeId), eq(options.code, code)))
      .returning({ id: options.id });
    return rows.length > 0;
  }
}
