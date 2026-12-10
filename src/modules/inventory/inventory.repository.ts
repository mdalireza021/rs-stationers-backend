import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  catalogBrands as brands,
  catalogInventoryLevels as levels,
  catalogInventoryLocations as locations,
  catalogInventoryMovements as movements,
  catalogProducts as products,
  catalogProductVariants as variants,
  catalogStockReservations as reservations,
  type InventoryMovementType,
} from '../../database/schema/product-catalog.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { productInCategory } from '../../database/product-in-category.js';
import type { Executor } from '../attributes/attribute.repository.js';
import { STOCK_STATUS_SQL, type StockStatus } from './stock-status.js';

export type LevelRow = typeof levels.$inferSelect;
export type MovementRow = typeof movements.$inferSelect;

export interface LevelKey {
  variantId: string;
  locationId: string;
}

/** Why a level changed, as its movement records it. */
export interface MovementContext {
  type: InventoryMovementType;
  actorCustomerId?: number | null;
  note?: string | null;
  reservationId?: string;
  orderId?: number | null;
  requestKey?: string | null;
  requestHash?: string | null;
}

export interface LevelDelta {
  onHand?: number;
  reserved?: number;
  safetyStock?: number;
}

export interface StockRow {
  variantRowId: string;
  variantId: number;
  sku: string;
  productId: number;
  productName: string;
  level: LevelRow | null;
}

const at = ({ variantId, locationId }: LevelKey) =>
  and(eq(levels.variantId, variantId), eq(levels.locationId, locationId));

const available = sql`${levels.onHandQty} - ${levels.reservedQty} - ${levels.safetyStockQty}`;

/**
 * Stock levels and their history. A level only changes here, and every change
 * writes a movement in the same transaction.
 */
@Injectable()
export class InventoryRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The warehouse in use; others are added beside it later. */
  async defaultLocationId(executor: Executor = this.db): Promise<string> {
    const [row] = await executor
      .select({ id: locations.id })
      .from(locations)
      .where(eq(locations.isDefault, true));
    if (!row) throw new Error('There is no default inventory location');
    return row.id;
  }

  /** The level, created empty if missing and locked until the commit. */
  async lockLevel(key: LevelKey, tx: Transaction): Promise<LevelRow> {
    await tx.insert(levels).values(key).onConflictDoNothing();
    const [row] = await tx.select().from(levels).where(at(key)).for('update');
    return row;
  }

  /**
   * Holds `quantity` if it is available or may be backordered. One statement,
   * so requests racing for the last units cannot both get them.
   */
  async tryReserve(
    key: LevelKey,
    quantity: number,
    context: MovementContext,
    tx: Transaction,
  ): Promise<boolean> {
    return this.change(
      key,
      { reserved: quantity },
      context,
      tx,
      sql`case when ${levels.allowBackorder}
        then ${levels.backorderLimit} is null or ${available} - ${quantity} >= -${levels.backorderLimit}
        else ${available} >= ${quantity} end`,
    );
  }

  /**
   * Applies `delta` and records it. False, with nothing written, when the
   * level is missing, `condition` fails or on hand would go below zero.
   */
  async change(
    key: LevelKey,
    delta: LevelDelta,
    context: MovementContext,
    tx: Transaction,
    condition?: SQL,
  ): Promise<boolean> {
    const { onHand = 0, reserved = 0, safetyStock = 0 } = delta;
    const [after] = await tx
      .update(levels)
      .set({
        onHandQty: sql`${levels.onHandQty} + ${onHand}`,
        reservedQty: sql`${levels.reservedQty} + ${reserved}`,
        safetyStockQty: sql`${levels.safetyStockQty} + ${safetyStock}`,
        updatedAt: sql`now()`,
      })
      .where(and(at(key), sql`${levels.onHandQty} + ${onHand} >= 0`, condition))
      .returning();
    if (!after) return false;
    await tx.insert(movements).values({
      ...key,
      ...context,
      onHandDelta: onHand,
      reservedDelta: reserved,
      safetyStockDelta: safetyStock,
      onHandAfter: after.onHandQty,
      reservedAfter: after.reservedQty,
      safetyStockAfter: after.safetyStockQty,
    });
    return true;
  }

  async saveSettings(
    key: LevelKey,
    settings: Pick<
      LevelRow,
      'lowStockThreshold' | 'allowBackorder' | 'backorderLimit'
    >,
    tx: Transaction,
  ): Promise<void> {
    await tx
      .update(levels)
      .set({ ...settings, updatedAt: sql`now()` })
      .where(at(key));
  }

  /** The hash of an earlier adjustment with this request id. */
  async requestHash(
    requestKey: string,
    executor: Executor = this.db,
  ): Promise<string | null | undefined> {
    const [row] = await executor
      .select({ hash: movements.requestHash })
      .from(movements)
      .where(eq(movements.requestKey, requestKey))
      .limit(1);
    return row?.hash;
  }

  /** Live variants with their stock at one location. */
  async stock(
    locationId: string,
    filter: {
      variantCodes?: number[];
      search?: string;
      status?: StockStatus;
      brandCode?: number;
      categoryCode?: number;
      /** Only what needs restocking: low, out or backordered, still sold. */
      shortOnly?: boolean;
      sortBy?: 'sku' | 'productName' | 'availableQty';
      sortOrder?: 'asc' | 'desc';
      limit?: number;
      offset?: number;
    },
  ): Promise<{ rows: StockRow[]; total: number }> {
    const join = and(
      eq(levels.variantId, variants.id),
      eq(levels.locationId, locationId),
    );
    const where = and(
      isNull(variants.deletedAt),
      isNull(products.deletedAt),
      filter.variantCodes
        ? inArray(variants.code, filter.variantCodes)
        : undefined,
      filter.search
        ? ilike(variants.sku, containsPattern(filter.search))
        : undefined,
      filter.status ? sql`${STOCK_STATUS_SQL} = ${filter.status}` : undefined,
      filter.brandCode
        ? sql`${products.brandId} = (select ${brands.id} from ${brands} where ${brands.code} = ${filter.brandCode})`
        : undefined,
      filter.categoryCode ? productInCategory(filter.categoryCode) : undefined,
      filter.shortOnly
        ? and(
            sql`${STOCK_STATUS_SQL} <> 'IN_STOCK'`,
            eq(variants.status, 'ACTIVE'),
            ne(products.status, 'ARCHIVED'),
          )
        : undefined,
    );
    const sorted = {
      sku: variants.sku,
      productName: products.name,
      availableQty: sql`coalesce(${levels.availableQty}, 0)`,
    }[filter.sortBy ?? 'sku'];
    const direction = filter.sortOrder === 'desc' ? desc : asc;
    const query = this.db
      .select({
        variantRowId: variants.id,
        variantId: variants.code,
        sku: variants.sku,
        productId: products.code,
        productName: products.name,
        level: levels,
      })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(levels, join)
      .where(where)
      .orderBy(direction(sorted), asc(variants.code))
      .$dynamic();
    if (filter.limit !== undefined) {
      query.limit(filter.limit).offset(filter.offset ?? 0);
    }
    const [rows, [{ total }]] = await Promise.all([
      query,
      this.db
        .select({ total: count() })
        .from(variants)
        .innerJoin(products, eq(products.id, variants.productId))
        .leftJoin(levels, join)
        .where(where),
    ]);
    return { rows, total };
  }

  /** A variant's movements, newest first. */
  async history(
    variantRowId: string,
    limit: number,
    offset: number,
  ): Promise<{
    rows: (MovementRow & { reservationCode: number | null })[];
    total: number;
  }> {
    const where = eq(movements.variantId, variantRowId);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ movement: movements, reservationCode: reservations.code })
        .from(movements)
        .leftJoin(reservations, eq(reservations.id, movements.reservationId))
        .where(where)
        .orderBy(desc(movements.sequence))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(movements).where(where),
    ]);
    return {
      rows: rows.map(({ movement, reservationCode }) => ({
        ...movement,
        reservationCode,
      })),
      total,
    };
  }
}
