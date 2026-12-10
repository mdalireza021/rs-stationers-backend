import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  lte,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  catalogProducts as products,
  catalogProductVariants as variants,
  catalogStockReservationItems as items,
  catalogStockReservations as reservations,
  type ReservationStatus,
} from '../../database/schema/product-catalog.js';
import type { Executor } from '../attributes/attribute.repository.js';

export type ReservationRow = typeof reservations.$inferSelect;

export interface ReservationItemRow {
  reservationId: string;
  variantRowId: string;
  locationId: string;
  variantId: number;
  sku: string;
  quantity: number;
}

export interface SellableVariant {
  id: string;
  code: number;
  sku: string;
}

@Injectable()
export class ReservationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Inserts it, unless the reference is taken: then undefined. */
  async insert(
    row: typeof reservations.$inferInsert,
    tx: Transaction,
  ): Promise<ReservationRow | undefined> {
    const [inserted] = await tx
      .insert(reservations)
      .values(row)
      .onConflictDoNothing({ target: reservations.reference })
      .returning();
    return inserted;
  }

  async addItems(
    rows: (typeof items.$inferInsert)[],
    tx: Transaction,
  ): Promise<void> {
    await tx.insert(items).values(rows);
  }

  /**
   * The variants that can be sold now, locked against being changed or
   * deleted until the commit. Reservations do not block each other.
   */
  async lockSellable(
    codes: number[],
    tx: Transaction,
  ): Promise<SellableVariant[]> {
    return tx
      .select({ id: variants.id, code: variants.code, sku: variants.sku })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        and(
          inArray(variants.code, codes),
          eq(variants.status, 'ACTIVE'),
          isNull(variants.deletedAt),
          eq(products.status, 'ACTIVE'),
          isNull(products.deletedAt),
        ),
      )
      .for('share');
  }

  async byReference(
    reference: string,
    executor: Executor = this.db,
    lock = false,
  ): Promise<ReservationRow | undefined> {
    const query = executor
      .select()
      .from(reservations)
      .where(eq(reservations.reference, reference));
    const [row] = await (lock ? query.for('update') : query);
    return row;
  }

  async byCode(code: number): Promise<ReservationRow | undefined> {
    const [row] = await this.db
      .select()
      .from(reservations)
      .where(eq(reservations.code, code));
    return row;
  }

  /** Locked, if still pending, overdue and not held by another run. */
  async lockOverdue(
    id: string,
    now: Date,
    tx: Transaction,
  ): Promise<ReservationRow | undefined> {
    const [row] = await tx
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.id, id),
          eq(reservations.status, 'PENDING'),
          lte(reservations.expiresAt, now),
        ),
      )
      .for('update', { skipLocked: true });
    return row;
  }

  /** Overdue pending reservations, oldest first, maybe only of some variants. */
  async overdueIds(
    now: Date,
    limit: number,
    variantCodes?: number[],
  ): Promise<string[]> {
    const holding = variantCodes
      ? exists(
          this.db
            .select({ one: sql`1` })
            .from(items)
            .innerJoin(variants, eq(variants.id, items.variantId))
            .where(
              and(
                eq(items.reservationId, reservations.id),
                inArray(variants.code, variantCodes),
              ),
            ),
        )
      : undefined;
    const rows = await this.db
      .select({ id: reservations.id })
      .from(reservations)
      .where(
        and(
          eq(reservations.status, 'PENDING'),
          lte(reservations.expiresAt, now),
          holding,
        ),
      )
      .orderBy(asc(reservations.expiresAt))
      .limit(limit);
    return rows.map((row) => row.id);
  }

  /** Items in the order their levels are locked in, everywhere. */
  async items(
    reservationIds: string[],
    executor: Executor = this.db,
  ): Promise<ReservationItemRow[]> {
    if (reservationIds.length === 0) return [];
    return executor
      .select({
        reservationId: items.reservationId,
        variantRowId: items.variantId,
        locationId: items.locationId,
        variantId: variants.code,
        sku: variants.sku,
        quantity: items.quantity,
      })
      .from(items)
      .innerJoin(variants, eq(variants.id, items.variantId))
      .where(inArray(items.reservationId, reservationIds))
      .orderBy(asc(items.variantId), asc(items.locationId));
  }

  async replaceItems(
    reservationId: string,
    rows: (typeof items.$inferInsert)[],
    tx: Transaction,
  ): Promise<void> {
    await tx.delete(items).where(eq(items.reservationId, reservationId));
    if (rows.length > 0) await tx.insert(items).values(rows);
  }

  async update(
    id: string,
    change: {
      status: ReservationStatus;
      expiresAt?: Date | null;
      orderId?: number | null;
    },
    tx: Transaction,
  ): Promise<void> {
    await tx
      .update(reservations)
      .set({ ...change, updatedAt: sql`now()` })
      .where(eq(reservations.id, id));
  }

  async page(
    status: ReservationStatus | undefined,
    limit: number,
    offset: number,
  ): Promise<{ rows: ReservationRow[]; total: number }> {
    const where = status ? eq(reservations.status, status) : undefined;
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(reservations)
        .where(where)
        .orderBy(desc(reservations.code))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(reservations).where(where),
    ]);
    return { rows, total };
  }
}
