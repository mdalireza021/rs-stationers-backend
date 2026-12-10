import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import type { ReservationStatus } from '../../database/schema/product-catalog.js';
import type {
  ReservationDto,
  ReservationPageDto,
} from './dto/reservation.dto.js';
import { InventoryErrorCode, InventoryException } from './inventory.errors.js';
import { InventoryRepository } from './inventory.repository.js';
import {
  ReservationRepository,
  type ReservationItemRow,
  type ReservationRow,
} from './reservation.repository.js';

/** How long a checkout holds stock unless it says otherwise. */
export const DEFAULT_RESERVATION_SECONDS = 15 * 60;
export const MAX_RESERVATION_ITEMS = 100;
/** Reservations of orders have this reference, then the order id. */
export const ORDER_REFERENCE_PREFIX = 'order:';
/** Reservations one run of the expiry job closes at most. */
export const EXPIRY_BATCH = 500;

export interface ReserveRequest {
  /** The idempotency key, such as a checkout number. */
  reference: string;
  items: { variantId: number; quantity: number }[];
  ttlSeconds?: number;
  orderId?: number | null;
  actorCustomerId?: number | null;
}

export interface ExpiryResult {
  expired: number;
  /** Whether more were due than one run takes. */
  more: boolean;
}

const invalid = (detail: string) =>
  new InventoryException(InventoryErrorCode.Invalid, detail);

const closed = (reservation: ReservationRow, status = reservation.status) =>
  new InventoryException(
    InventoryErrorCode.ReservationClosed,
    `The reservation is ${status}`,
  );

const isOverdue = ({ status, expiresAt }: ReservationRow, now: Date) =>
  status === 'PENDING' && expiresAt !== null && expiresAt <= now;

const toDto = (
  row: ReservationRow,
  items: ReservationItemRow[],
): ReservationDto => ({
  reservationId: row.code,
  reference: row.reference,
  status: row.status,
  expiresAt: row.expiresAt?.toISOString() ?? null,
  orderId: row.orderId,
  createdAt: row.createdAt.toISOString(),
  items: items
    .filter((item) => item.reservationId === row.id)
    .map(({ variantId, sku, quantity }) => ({ variantId, sku, quantity })),
});

/**
 * Holding, confirming, dispatching and releasing stock. Every operation can be
 * repeated: the second time changes nothing.
 *
 * `PENDING` (expires) → `CONFIRMED` (order placed) → `CONSUMED` (dispatched);
 * either of the first two can become `RELEASED`, and `PENDING` `EXPIRED`.
 */
@Injectable()
export class ReservationsService {
  constructor(
    private readonly reservations: ReservationRepository,
    private readonly inventory: InventoryRepository,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  /**
   * Holds every item or none. The same reference and items return the
   * reservation made before, whatever its status by now: check it.
   * @throws INSUFFICIENT_STOCK listing every short item.
   */
  async reserve(
    request: ReserveRequest,
    now: Date = new Date(),
  ): Promise<ReservationDto> {
    const wanted = this.merge(request);
    const codes = [...wanted.keys()];
    const requestHash = createHash('sha256')
      .update(JSON.stringify(codes.map((c) => [c, wanted.get(c)])))
      .digest('hex');
    // Stale holds must not block a sale when the job is late.
    await this.expireOverdue(now, codes);
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_RESERVATION);

    await this.transactions.run(async (tx) => {
      const row = await this.reservations.insert(
        {
          code,
          reference: request.reference,
          requestHash,
          status: 'PENDING',
          orderId: request.orderId ?? null,
          expiresAt: new Date(
            now.getTime() +
              (request.ttlSeconds ?? DEFAULT_RESERVATION_SECONDS) * 1000,
          ),
        },
        tx,
      );
      if (!row) {
        const earlier = await this.reservations.byReference(
          request.reference,
          tx,
        );
        if (earlier?.requestHash !== requestHash) {
          throw new InventoryException(InventoryErrorCode.ReservationConflict);
        }
        return;
      }

      const sellable = await this.reservations.lockSellable(codes, tx);
      const unavailable = codes.filter(
        (c) => !sellable.some((v) => v.code === c),
      );
      if (unavailable.length > 0) {
        throw new InventoryException(
          InventoryErrorCode.VariantNotAvailable,
          ...unavailable.map((c) => `Variant ${c} is not on sale`),
        );
      }

      const locationId = await this.inventory.defaultLocationId(tx);
      const short: string[] = [];
      // In row id order, as everywhere, so two buyers cannot deadlock.
      for (const variant of sellable.sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const held = await this.inventory.tryReserve(
          { variantId: variant.id, locationId },
          wanted.get(variant.code)!,
          {
            type: 'RESERVE',
            reservationId: row.id,
            orderId: row.orderId,
            actorCustomerId: request.actorCustomerId,
          },
          tx,
        );
        if (!held) short.push(`Not enough stock of ${variant.sku}`);
      }
      // Throwing rolls back the items that were held.
      if (short.length > 0) {
        throw new InventoryException(
          InventoryErrorCode.InsufficientStock,
          ...short,
        );
      }
      await this.reservations.addItems(
        sellable.map((variant) => ({
          reservationId: row.id,
          variantId: variant.id,
          locationId,
          quantity: wanted.get(variant.code)!,
        })),
        tx,
      );
    });
    return this.getByReference(request.reference);
  }

  /** The order is placed: hold the stock until it is dispatched. */
  async confirm(
    reference: string,
    orderId?: number,
    now: Date = new Date(),
  ): Promise<ReservationDto> {
    await this.locked(reference, async (reservation, tx) => {
      const { status } = reservation;
      if (status === 'CONFIRMED' || status === 'CONSUMED') return;
      if (status !== 'PENDING') throw closed(reservation);
      if (isOverdue(reservation, now)) throw closed(reservation, 'EXPIRED');
      await this.reservations.update(
        reservation.id,
        {
          status: 'CONFIRMED',
          expiresAt: null,
          orderId: orderId ?? reservation.orderId,
        },
        tx,
      );
    });
    return this.getByReference(reference);
  }

  /** The goods leave: they come off both on hand and reserved. */
  async consume(
    reference: string,
    actorCustomerId: number | null = null,
    now: Date = new Date(),
  ): Promise<ReservationDto> {
    await this.locked(reference, async (reservation, tx) => {
      const { status } = reservation;
      if (status === 'CONSUMED') return;
      if (status !== 'PENDING' && status !== 'CONFIRMED') {
        throw closed(reservation);
      }
      if (isOverdue(reservation, now)) throw closed(reservation, 'EXPIRED');
      for (const item of await this.reservations.items([reservation.id], tx)) {
        const taken = await this.inventory.change(
          { variantId: item.variantRowId, locationId: item.locationId },
          { onHand: -item.quantity, reserved: -item.quantity },
          {
            type: 'FULFILL',
            reservationId: reservation.id,
            orderId: reservation.orderId,
            actorCustomerId,
          },
          tx,
        );
        if (!taken) {
          throw new InventoryException(
            InventoryErrorCode.InsufficientStock,
            `${item.sku} is not in stock yet`,
          );
        }
      }
      await this.reservations.update(
        reservation.id,
        { status: 'CONSUMED', expiresAt: null },
        tx,
      );
    });
    return this.getByReference(reference);
  }

  /** Cancellation: the stock becomes available again. */
  async release(
    reference: string,
    actorCustomerId: number | null = null,
  ): Promise<ReservationDto> {
    await this.locked(reference, async (reservation, tx) => {
      const { status } = reservation;
      if (status === 'RELEASED' || status === 'EXPIRED') return;
      if (status === 'CONSUMED') throw closed(reservation);
      await this.free(reservation, 'RELEASED', actorCustomerId, tx);
    });
    return this.getByReference(reference);
  }

  /** Closes overdue holds, each in its own transaction. */
  async expireOverdue(
    now: Date = new Date(),
    variantCodes?: number[],
  ): Promise<ExpiryResult> {
    const ids = await this.reservations.overdueIds(
      now,
      EXPIRY_BATCH,
      variantCodes,
    );
    let expired = 0;
    for (const id of ids) {
      const done = await this.transactions.run(async (tx) => {
        const reservation = await this.reservations.lockOverdue(id, now, tx);
        if (!reservation) return false;
        await this.free(reservation, 'EXPIRED', null, tx);
        return true;
      });
      if (done) expired++;
    }
    return { expired, more: ids.length === EXPIRY_BATCH };
  }

  async getByReference(reference: string): Promise<ReservationDto> {
    return this.withItems(await this.reservations.byReference(reference));
  }

  async getByCode(code: number): Promise<ReservationDto> {
    return this.withItems(await this.reservations.byCode(code));
  }

  async releaseByCode(
    code: number,
    actorCustomerId: number,
  ): Promise<ReservationDto> {
    const { reference } = await this.getByCode(code);
    if (reference.startsWith(ORDER_REFERENCE_PREFIX)) {
      throw invalid(
        'This stock is held by an order; cancel or edit the order instead',
      );
    }
    return this.release(reference, actorCustomerId);
  }

  async page(
    status: ReservationStatus | undefined,
    pageNumber: number,
    pageSize: number,
  ): Promise<ReservationPageDto> {
    const { rows, total } = await this.reservations.page(
      status,
      pageSize,
      (pageNumber - 1) * pageSize,
    );
    const items = await this.reservations.items(rows.map((row) => row.id));
    return {
      items: rows.map((row) => toDto(row, items)),
      totalCount: total,
    };
  }

  private async withItems(
    row: ReservationRow | undefined,
  ): Promise<ReservationDto> {
    if (!row) {
      throw new InventoryException(InventoryErrorCode.ReservationNotFound);
    }
    return toDto(row, await this.reservations.items([row.id]));
  }

  private async locked(
    reference: string,
    work: (reservation: ReservationRow, tx: Transaction) => Promise<void>,
  ): Promise<void> {
    await this.transactions.run(async (tx) => {
      const reservation = await this.reservations.byReference(
        reference,
        tx,
        true,
      );
      if (!reservation) {
        throw new InventoryException(InventoryErrorCode.ReservationNotFound);
      }
      await work(reservation, tx);
    });
  }

  private async free(
    reservation: ReservationRow,
    status: 'RELEASED' | 'EXPIRED',
    actorCustomerId: number | null,
    tx: Transaction,
  ): Promise<void> {
    for (const item of await this.reservations.items([reservation.id], tx)) {
      const freed = await this.inventory.change(
        { variantId: item.variantRowId, locationId: item.locationId },
        { reserved: -item.quantity },
        {
          type: status === 'EXPIRED' ? 'EXPIRE' : 'RELEASE',
          reservationId: reservation.id,
          orderId: reservation.orderId,
          actorCustomerId,
        },
        tx,
      );
      if (!freed) throw new Error(`No stock record for ${item.sku}`);
    }
    await this.reservations.update(reservation.id, { status }, tx);
  }

  /** Quantities by variant code, lowest code first. */
  private merge({
    reference,
    items,
    ttlSeconds,
  }: ReserveRequest): Map<number, number> {
    if (!reference.trim() || reference.length > 200) {
      throw invalid('reference must have 1 to 200 characters');
    }
    if (items.length === 0 || items.length > MAX_RESERVATION_ITEMS) {
      throw invalid(`Reserve 1 to ${MAX_RESERVATION_ITEMS} items`);
    }
    if (ttlSeconds !== undefined && !(ttlSeconds >= 0)) {
      throw invalid('ttlSeconds must not be negative');
    }
    const wanted = new Map<number, number>();
    for (const { variantId, quantity } of [...items].sort(
      (a, b) => a.variantId - b.variantId,
    )) {
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
        throw invalid('Each quantity must be a whole number from 1');
      }
      wanted.set(variantId, (wanted.get(variantId) ?? 0) + quantity);
    }
    return wanted;
  }
}
