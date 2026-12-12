import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { skipOf } from '../../common/paging.js';
import {
  containsPattern,
  prefixPattern,
} from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { catalogProducts as products } from '../../database/schema/product-catalog.js';
import {
  widgetZoneProducts as zoneProducts,
  widgetZones as zones,
} from '../../database/schema/widget-zone.js';
import type { Executor } from '../attributes/attribute.repository.js';
import type { ProductRow } from '../product-management/product.repository.js';
import type { WidgetZoneListQueryDto } from './dto/widget-zone.dto.js';

export type ZoneRow = typeof zones.$inferSelect;

/** A zone with how many of its products there are. */
export interface ZoneWithCounts {
  zone: ZoneRow;
  productCount: number;
  unavailableCount: number;
}

/** What an administrator saves of a zone. */
export type ZoneInput = Omit<ZoneRow, 'zoneId' | 'createdAt' | 'updatedAt'>;

/** A product of a zone, as stored. */
export interface ZoneProductRow {
  product: ProductRow;
  assignedAt: Date;
}

/** Products that are deleted do not count, whatever they are assigned to. */
const LIVE = isNull(products.deletedAt);

/** PostgreSQL access for widget zones and their products. */
@Injectable()
export class WidgetZoneRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  nextId(): Promise<number> {
    return this.ids.next(ID_SEQUENCES.WIDGET_ZONE);
  }

  async countZones(executor: Executor = this.db): Promise<number> {
    const [{ total }] = await executor.select({ total: count() }).from(zones);
    return total;
  }

  async insert(
    zoneId: number,
    input: ZoneInput,
    executor: Executor = this.db,
  ): Promise<ZoneRow> {
    const [created] = await executor
      .insert(zones)
      .values({ ...input, zoneId })
      .returning();
    return created;
  }

  /** The zone; `lock` holds its row for the transaction, which serializes edits of its products. */
  async find(
    zoneId: number,
    executor: Executor = this.db,
    lock = false,
  ): Promise<ZoneRow | undefined> {
    const query = executor.select().from(zones).where(eq(zones.zoneId, zoneId));
    const [row] = await (lock ? query.for('update') : query);
    return row;
  }

  /** The zone with this system name. */
  async findBySystemName(systemName: string): Promise<ZoneRow | undefined> {
    const [row] = await this.db
      .select()
      .from(zones)
      .where(eq(zones.systemName, systemName));
    return row;
  }

  /** Every zone, in display order. */
  all(): Promise<ZoneRow[]> {
    return this.db
      .select()
      .from(zones)
      .orderBy(asc(zones.displayOrder), asc(zones.zoneId));
  }

  /** Zones that are active and inside their window at `at`. */
  liveZones(at: Date): Promise<ZoneRow[]> {
    return this.db
      .select()
      .from(zones)
      .where(this.live(at))
      .orderBy(asc(zones.displayOrder), asc(zones.zoneId));
  }

  /** The condition of a zone customers see. */
  live(at: Date): SQL | undefined {
    return and(
      eq(zones.isActive, true),
      or(isNull(zones.startsAt), lte(zones.startsAt, at)),
      or(isNull(zones.endsAt), gt(zones.endsAt, at)),
    );
  }

  /** Used system names starting with `base`. */
  async systemNamesLike(base: string): Promise<string[]> {
    const rows = await this.db
      .select({ systemName: zones.systemName })
      .from(zones)
      .where(ilike(zones.systemName, prefixPattern(base)));
    return rows.map((row) => row.systemName);
  }

  async update(
    zoneId: number,
    changes: Partial<ZoneInput>,
    executor: Executor = this.db,
  ): Promise<ZoneRow | undefined> {
    const [row] = await executor
      .update(zones)
      .set(changes)
      .where(eq(zones.zoneId, zoneId))
      .returning();
    return row;
  }

  /** Whether there was such a zone. Its product rows go with it. */
  async delete(zoneId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(zones)
      .where(eq(zones.zoneId, zoneId))
      .returning({ zoneId: zones.zoneId });
    return deleted.length > 0;
  }

  /** Every zone id, in display order; `lock` holds the rows. */
  async allIds(executor: Executor, lock = false): Promise<number[]> {
    const query = executor
      .select({ zoneId: zones.zoneId })
      .from(zones)
      .orderBy(asc(zones.displayOrder), asc(zones.zoneId));
    const rows = await (lock ? query.for('update') : query);
    return rows.map((row) => row.zoneId);
  }

  /** Gives the zones display orders 0, 1, 2... in the order listed. */
  async setDisplayOrders(zoneIds: number[], executor: Executor): Promise<void> {
    for (const [index, zoneId] of zoneIds.entries()) {
      await executor
        .update(zones)
        .set({ displayOrder: index })
        .where(eq(zones.zoneId, zoneId));
    }
  }

  /** The counts of the products of each zone, by zone id. */
  async counts(
    zoneIds: number[],
    executor: Executor = this.db,
  ): Promise<Map<number, { productCount: number; unavailableCount: number }>> {
    if (zoneIds.length === 0) return new Map();
    const rows = await executor
      .select({
        zoneId: zoneProducts.zoneId,
        productCount: count(),
        unavailableCount:
          sql<number>`count(*) filter (where ${products.status} <> 'ACTIVE')`.mapWith(
            Number,
          ),
      })
      .from(zoneProducts)
      .innerJoin(products, eq(products.id, zoneProducts.productId))
      .where(and(inArray(zoneProducts.zoneId, zoneIds), LIVE))
      .groupBy(zoneProducts.zoneId);
    return new Map(
      rows.map((row) => [
        row.zoneId,
        {
          productCount: row.productCount,
          unavailableCount: row.unavailableCount,
        },
      ]),
    );
  }

  async page(
    filter: WidgetZoneListQueryDto,
  ): Promise<{ rows: ZoneRow[]; total: number }> {
    const pattern = filter.search ? containsPattern(filter.search) : undefined;
    const where = and(
      filter.isActive === undefined
        ? undefined
        : eq(zones.isActive, filter.isActive),
      pattern
        ? or(ilike(zones.name, pattern), ilike(zones.systemName, pattern))
        : undefined,
    );
    const sortBy = filter.sortBy ?? 'displayOrder';
    const direction = (filter.sortOrder ?? 'asc') === 'desc' ? desc : asc;
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(zones)
        .where(where)
        .orderBy(direction(zones[sortBy]), direction(zones.zoneId))
        .limit(filter.pageSize)
        .offset(skipOf(filter)),
      this.db.select({ total: count() }).from(zones).where(where),
    ]);
    return { rows, total };
  }

  /** The products with these public ids that are not deleted. */
  productsByCode(
    codes: number[],
    executor: Executor = this.db,
  ): Promise<ProductRow[]> {
    if (codes.length === 0) return Promise.resolve([]);
    return executor
      .select()
      .from(products)
      .where(and(inArray(products.code, codes), LIVE));
  }

  /**
   * The zone's products that are not deleted, in display order. Rows of a
   * deleted product are left out (and cleaned up by the next write).
   */
  async members(
    zoneId: number,
    executor: Executor = this.db,
    page?: { skip: number; take: number },
  ): Promise<ZoneProductRow[]> {
    const query = executor
      .select({ product: products, assignedAt: zoneProducts.createdAt })
      .from(zoneProducts)
      .innerJoin(products, eq(products.id, zoneProducts.productId))
      .where(and(eq(zoneProducts.zoneId, zoneId), LIVE))
      .orderBy(asc(zoneProducts.position), asc(products.code))
      .$dynamic();
    return page ? query.limit(page.take).offset(page.skip) : query;
  }

  /** The public ids of the products among `codes` that the zone holds. */
  async assignedCodes(
    zoneId: number,
    codes: number[],
    executor: Executor = this.db,
  ): Promise<Set<number>> {
    if (codes.length === 0) return new Set();
    const rows = await executor
      .select({ code: products.code })
      .from(zoneProducts)
      .innerJoin(products, eq(products.id, zoneProducts.productId))
      .where(
        and(
          eq(zoneProducts.zoneId, zoneId),
          inArray(products.code, codes),
          LIVE,
        ),
      );
    return new Set(rows.map((row) => row.code));
  }

  /**
   * Makes the zone hold exactly these products in this order (positions 0,
   * 1, 2...). Products that stay keep the date they were assigned; the rest
   * are removed, rows of deleted products included.
   */
  async writeList(
    zoneId: number,
    productIds: string[],
    executor: Executor,
  ): Promise<void> {
    await executor
      .delete(zoneProducts)
      .where(
        and(
          eq(zoneProducts.zoneId, zoneId),
          productIds.length > 0
            ? notInArray(zoneProducts.productId, productIds)
            : undefined,
        ),
      );
    if (productIds.length === 0) return;
    await executor
      .insert(zoneProducts)
      .values(
        productIds.map((productId, position) => ({
          zoneId,
          productId,
          position,
        })),
      )
      .onConflictDoUpdate({
        target: [zoneProducts.zoneId, zoneProducts.productId],
        set: { position: sql`excluded.position`, updatedAt: new Date() },
      });
  }
}
