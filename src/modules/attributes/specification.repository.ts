import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogAttributeOptions as options,
  catalogProductAttributeValues as values,
  catalogProductCategories as productCategories,
  catalogProducts as products,
} from '../../database/schema/product-catalog.js';
import type { Executor } from './attribute.repository.js';
import type { SpecificationRow } from './specification-validation.js';

/** A product's specification values. */
@Injectable()
export class SpecificationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * The row id of a product that is not deleted. `lock` makes two saves of
   * the same product run one after the other.
   */
  async productId(
    code: number,
    executor: Executor = this.db,
    lock = false,
  ): Promise<string | undefined> {
    const query = executor
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.code, code), isNull(products.deletedAt)));
    const [row] = await (lock ? query.for('no key update') : query);
    return row?.id;
  }

  async categoryIds(productId: string, executor: Executor): Promise<string[]> {
    const rows = await executor
      .select({ id: productCategories.categoryId })
      .from(productCategories)
      .where(eq(productCategories.productId, productId));
    return rows.map((row) => row.id);
  }

  async list(productId: string, executor: Executor = this.db) {
    return executor
      .select({ value: values, attribute: definitions, option: options })
      .from(values)
      .innerJoin(definitions, eq(definitions.id, values.attributeId))
      .leftJoin(options, eq(options.id, values.optionId))
      .where(eq(values.productId, productId))
      .orderBy(
        asc(values.displayOrder),
        asc(options.displayOrder),
        asc(options.code),
      );
  }

  async replace(
    productId: string,
    rows: SpecificationRow[],
    executor: Executor,
  ): Promise<void> {
    await executor.delete(values).where(eq(values.productId, productId));
    if (rows.length > 0) {
      await executor
        .insert(values)
        .values(rows.map((row) => ({ ...row, productId })));
    }
    await executor
      .update(products)
      .set({ updatedAt: new Date() })
      .where(eq(products.id, productId));
  }
}
