import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  catalogAttributeDefinitions as definitions,
  catalogCategories as categories,
  catalogCategoryAttributes as links,
} from '../../database/schema/product-catalog.js';
import type { AttributeRow, Executor } from './attribute.repository.js';

export interface AssignmentSettings {
  isRequired: boolean;
  isFilterable: boolean;
  displayOrder: number;
}

/** An attribute a category has, its own or an ancestor's. */
export interface EffectiveAttribute extends AssignmentSettings {
  attribute: AttributeRow;
  /** The code of the category that assigns it. */
  sourceCategoryCode: number;
  inherited: boolean;
}

/** Which attributes a category uses. */
@Injectable()
export class CategoryAttributeRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The row id of a category that is not deleted. */
  async categoryId(code: number): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.code, code), isNull(categories.deletedAt)));
    return row?.id;
  }

  /**
   * The attributes of a category including those inherited from its
   * ancestors; the nearest assignment of an attribute wins. In display order.
   */
  async effective(
    categoryId: string,
    executor: Executor = this.db,
  ): Promise<EffectiveAttribute[]> {
    // The category itself (depth 0), then its ancestors.
    const chain = (await executor.execute<Record<string, unknown>>(sql`
      with recursive chain as (
        select id, parent_id, 0 as depth from ${categories}
         where id = ${categoryId}
        union all
        select c.id, c.parent_id, chain.depth + 1
          from ${categories} c join chain on c.id = chain.parent_id
      )
      select id, depth from chain
    `)) as { rows: { id: string; depth: number }[] };
    const depths = new Map(chain.rows.map((r) => [r.id, Number(r.depth)]));
    if (depths.size === 0) return [];

    const rows = await executor
      .select({
        link: links,
        attribute: definitions,
        categoryCode: categories.code,
      })
      .from(links)
      .innerJoin(definitions, eq(definitions.id, links.attributeId))
      .innerJoin(categories, eq(categories.id, links.categoryId))
      .where(
        and(
          inArray(links.categoryId, [...depths.keys()]),
          isNull(categories.deletedAt),
        ),
      );

    const nearest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const current = nearest.get(row.attribute.id);
      if (
        !current ||
        depths.get(row.link.categoryId)! < depths.get(current.link.categoryId)!
      ) {
        nearest.set(row.attribute.id, row);
      }
    }
    return [...nearest.values()]
      .sort(
        (a, b) =>
          a.link.displayOrder - b.link.displayOrder ||
          a.attribute.name.localeCompare(b.attribute.name) ||
          a.attribute.code - b.attribute.code,
      )
      .map(({ link, attribute, categoryCode }) => ({
        attribute,
        isRequired: link.isRequired,
        isFilterable: link.isFilterable,
        displayOrder: link.displayOrder,
        sourceCategoryCode: categoryCode,
        inherited: link.categoryId !== categoryId,
      }));
  }

  /** Assigns the attribute, or changes how it is assigned. */
  async save(
    categoryId: string,
    attributeId: string,
    settings: AssignmentSettings,
  ): Promise<void> {
    await this.db
      .insert(links)
      .values({ categoryId, attributeId, ...settings })
      .onConflictDoUpdate({
        target: [links.categoryId, links.attributeId],
        set: settings,
      });
  }

  /** False when the category did not assign it itself. */
  async remove(categoryId: string, attributeId: string): Promise<boolean> {
    const rows = await this.db
      .delete(links)
      .where(
        and(
          eq(links.categoryId, categoryId),
          eq(links.attributeId, attributeId),
        ),
      )
      .returning({ id: links.attributeId });
    return rows.length > 0;
  }
}
