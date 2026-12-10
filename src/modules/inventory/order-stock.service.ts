import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { InventoryErrorCode, InventoryException } from './inventory.errors.js';
import { InventoryRepository } from './inventory.repository.js';
import {
  ReservationRepository,
  type ReservationItemRow,
  type ReservationRow,
} from './reservation.repository.js';
import {
  ORDER_REFERENCE_PREFIX,
  ReservationsService,
} from './reservations.service.js';

/** What an order needs of one variant, by its public id. */
export interface OrderStockLine {
  variantId: number;
  quantity: number;
}

/** Variants that are not on sale or lack the stock, by public id. */
export class OrderStockShortError extends Error {
  constructor(readonly variantIds: number[]) {
    super(`Not enough stock of variants ${variantIds.join(', ')}`);
  }
}

const referenceOf = (orderId: number) => `${ORDER_REFERENCE_PREFIX}${orderId}`;

/** Quantities by variant, lines of the same variant added up. */
function totals(lines: readonly OrderStockLine[]): Map<number, number> {
  const wanted = new Map<number, number>();
  for (const { variantId, quantity } of lines) {
    wanted.set(variantId, (wanted.get(variantId) ?? 0) + quantity);
  }
  return wanted;
}

/**
 * The stock of an order's variant lines, as one reservation per order. Every
 * method runs in the caller's transaction, so stock and order change together
 * or not at all, and levels are always locked in variant row id order.
 *
 * Placed: `CONFIRMED` (held). Shipped: `CONSUMED` (gone). Cancelled or
 * returned: `RELEASED`. Repeating a step changes nothing.
 */
@Injectable()
export class OrderStockService {
  constructor(
    private readonly reservations: ReservationRepository,
    private readonly inventory: InventoryRepository,
    private readonly holds: ReservationsService,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * The id a new order reservation would get. Taken before the transaction:
   * inside it, it would need a second pool connection.
   */
  newReservationCode(): Promise<number> {
    return this.ids.next(ID_SEQUENCES.CATALOG_RESERVATION);
  }

  /**
   * Frees overdue checkout holds of these variants. Call before opening the
   * order's transaction: it runs its own.
   */
  async expireOverdue(variantIds: number[], now: Date): Promise<number> {
    if (variantIds.length === 0) return 0;
    return (await this.holds.expireOverdue(now, variantIds)).expired;
  }

  /**
   * Makes the order hold exactly these quantities: for a placed order, all of
   * them; for an edited one, the difference. The order must already be saved
   * in this transaction.
   * `reservationCode` (from `newReservationCode`) is used if the order holds
   * nothing yet.
   * @throws OrderStockShortError naming every variant that cannot be held:
   *   the transaction must then be rolled back.
   * @throws InventoryException when the order's stock already left.
   */
  async hold(
    orderId: number,
    lines: readonly OrderStockLine[],
    actorCustomerId: number | null,
    reservationCode: number,
    tx: Transaction,
  ): Promise<void> {
    const wanted = totals(lines);
    let reservation = await this.find(orderId, tx);
    if (!reservation && wanted.size === 0) return;
    reservation ??= await this.create(orderId, reservationCode, wanted, tx);
    if (reservation.status === 'CONSUMED') throw closed(reservation);

    const held =
      reservation.status === 'CONFIRMED'
        ? await this.reservations.items([reservation.id], tx)
        : [];
    const heldCodes = new Set(held.map((item) => item.variantId));
    const increased = [...wanted].filter(
      ([code, quantity]) =>
        quantity > (held.find((i) => i.variantId === code)?.quantity ?? 0),
    );
    const sellable = await this.reservations.lockSellable(
      increased.map(([code]) => code),
      tx,
    );
    const unsold = increased
      .map(([code]) => code)
      .filter((code) => !sellable.some((v) => v.code === code));
    if (unsold.length > 0) throw new OrderStockShortError(unsold);

    const locationId = await this.inventory.defaultLocationId(tx);
    const changes = [
      ...held.map((item) => ({
        variantRowId: item.variantRowId,
        code: item.variantId,
        locationId: item.locationId,
        before: item.quantity,
        after: wanted.get(item.variantId) ?? 0,
      })),
      ...sellable
        .filter((variant) => !heldCodes.has(variant.code))
        .map((variant) => ({
          variantRowId: variant.id,
          code: variant.code,
          locationId,
          before: 0,
          after: wanted.get(variant.code)!,
        })),
    ].sort((a, b) => (a.variantRowId < b.variantRowId ? -1 : 1));

    const short: number[] = [];
    for (const change of changes) {
      const key = {
        variantId: change.variantRowId,
        locationId: change.locationId,
      };
      const context = {
        reservationId: reservation.id,
        orderId,
        actorCustomerId,
      };
      const delta = change.after - change.before;
      if (delta > 0) {
        const taken = await this.inventory.tryReserve(
          key,
          delta,
          { type: 'RESERVE', ...context },
          tx,
        );
        if (!taken) short.push(change.code);
      } else if (delta < 0) {
        await this.must(
          this.inventory.change(
            key,
            { reserved: delta },
            { type: 'RELEASE', ...context },
            tx,
          ),
        );
      }
    }
    if (short.length > 0) throw new OrderStockShortError(short);

    const kept = changes.filter((change) => change.after > 0);
    await this.reservations.replaceItems(
      reservation.id,
      kept.map((change) => ({
        reservationId: reservation.id,
        variantId: change.variantRowId,
        locationId: change.locationId,
        quantity: change.after,
      })),
      tx,
    );
    await this.reservations.update(
      reservation.id,
      { status: kept.length > 0 ? 'CONFIRMED' : 'RELEASED', expiresAt: null },
      tx,
    );
  }

  /** Cancelled before dispatch: the held units become available again. */
  async release(
    orderId: number,
    actorCustomerId: number | null,
    tx: Transaction,
  ): Promise<void> {
    await this.each(
      orderId,
      'CONFIRMED',
      'RELEASED',
      (item, context) =>
        this.inventory.change(
          { variantId: item.variantRowId, locationId: item.locationId },
          { reserved: -item.quantity },
          { type: 'RELEASE', ...context, actorCustomerId },
          tx,
        ),
      tx,
    );
  }

  /** Dispatched: the held units leave the store. */
  async consume(
    orderId: number,
    actorCustomerId: number | null,
    tx: Transaction,
  ): Promise<void> {
    await this.each(
      orderId,
      'CONFIRMED',
      'CONSUMED',
      async (item, context) => {
        const taken = await this.inventory.change(
          { variantId: item.variantRowId, locationId: item.locationId },
          { onHand: -item.quantity, reserved: -item.quantity },
          { type: 'FULFILL', ...context, actorCustomerId },
          tx,
        );
        if (!taken) {
          // A backorder that has not arrived.
          throw new InventoryException(
            InventoryErrorCode.InsufficientStock,
            `${item.sku} is not in stock yet; receive it before shipping`,
          );
        }
        return true;
      },
      tx,
    );
  }

  /** A shipped parcel came back: the units are on the shelf again. */
  async takeBack(
    orderId: number,
    actorCustomerId: number | null,
    tx: Transaction,
  ): Promise<void> {
    await this.each(
      orderId,
      'CONSUMED',
      'RELEASED',
      (item, context) =>
        this.inventory.change(
          { variantId: item.variantRowId, locationId: item.locationId },
          { onHand: item.quantity },
          { type: 'RETURN', ...context, actorCustomerId },
          tx,
        ),
      tx,
    );
  }

  /**
   * Moves the order's reservation from `from` to `to`, applying `work` to
   * each item. Nothing happens in any other status, or without one.
   */
  private async each(
    orderId: number,
    from: ReservationRow['status'],
    to: ReservationRow['status'],
    work: (
      item: ReservationItemRow,
      context: { reservationId: string; orderId: number },
    ) => Promise<boolean>,
    tx: Transaction,
  ): Promise<void> {
    const reservation = await this.find(orderId, tx);
    if (reservation?.status !== from) return;
    for (const item of await this.reservations.items([reservation.id], tx)) {
      await this.must(work(item, { reservationId: reservation.id, orderId }));
    }
    await this.reservations.update(reservation.id, { status: to }, tx);
  }

  private async must(change: Promise<boolean>): Promise<void> {
    if (!(await change)) throw new Error('There is no stock record to change');
  }

  /** The order's reservation, locked until the commit. */
  private find(
    orderId: number,
    tx: Transaction,
  ): Promise<ReservationRow | undefined> {
    return this.reservations.byReference(referenceOf(orderId), tx, true);
  }

  private async create(
    orderId: number,
    code: number,
    wanted: ReadonlyMap<number, number>,
    tx: Transaction,
  ): Promise<ReservationRow> {
    const row = await this.reservations.insert(
      {
        code,
        reference: referenceOf(orderId),
        requestHash: createHash('sha256')
          .update(JSON.stringify([...wanted]))
          .digest('hex'),
        // Released until `hold` has taken the stock.
        status: 'RELEASED',
        orderId,
        expiresAt: null,
      },
      tx,
    );
    if (!row) throw new Error(`Order ${orderId} already holds stock`);
    return row;
  }
}

const closed = (reservation: ReservationRow) =>
  new InventoryException(
    InventoryErrorCode.ReservationClosed,
    `The reservation is ${reservation.status}`,
  );
