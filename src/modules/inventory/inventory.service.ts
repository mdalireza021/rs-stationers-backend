import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import {
  VariantErrorCode,
  VariantException,
} from '../variants/variants.errors.js';
import type {
  AdjustmentDto,
  AdjustmentsFormDto,
  InventoryPageDto,
  InventoryQueryDto,
  MovementPageDto,
  StockDto,
  StockFilterQueryDto,
  StockSettingsFormDto,
} from './dto/inventory.dto.js';
import { InventoryErrorCode, InventoryException } from './inventory.errors.js';
import {
  InventoryRepository,
  type LevelKey,
  type MovementContext,
  type StockRow,
} from './inventory.repository.js';
import {
  availableQty,
  NO_STOCK,
  stockStatus,
  type StockStatus,
} from './stock-status.js';

const toStockDto = (row: StockRow): StockDto => {
  const level = row.level ?? NO_STOCK;
  return {
    variantId: row.variantId,
    sku: row.sku,
    productId: row.productId,
    productName: row.productName,
    onHandQty: level.onHandQty,
    reservedQty: level.reservedQty,
    safetyStockQty: level.safetyStockQty,
    availableQty: availableQty(level),
    lowStockThreshold: level.lowStockThreshold,
    allowBackorder: level.allowBackorder,
    backorderLimit: level.backorderLimit,
    status: stockStatus(level),
  };
};

/** The rules between an adjustment's type and its quantity. */
export function checkAdjustment({
  type,
  quantity,
  variantId,
}: AdjustmentDto): void {
  const valid =
    type === 'COUNT'
      ? quantity >= 0
      : type === 'ADJUSTMENT'
        ? quantity !== 0
        : quantity > 0;
  if (!valid) {
    const rule =
      type === 'COUNT'
        ? 'not negative'
        : type === 'ADJUSTMENT'
          ? 'not zero'
          : 'above zero';
    throw new InventoryException(
      InventoryErrorCode.Invalid,
      `Variant ${variantId}: the quantity of ${type} must be ${rule}`,
    );
  }
}

/** Reading stock, and the changes an administrator makes to it. */
@Injectable()
export class InventoryService {
  constructor(
    private readonly inventory: InventoryRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(query: InventoryQueryDto): Promise<InventoryPageDto> {
    return this.page(query, {
      status: query.status,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    });
  }

  /** Active variants that are low, out or backordered, emptiest first. */
  async lowStock(query: StockFilterQueryDto): Promise<InventoryPageDto> {
    return this.page(query, { shortOnly: true, sortBy: 'availableQty' });
  }

  private async page(
    query: StockFilterQueryDto,
    extra: Parameters<InventoryRepository['stock']>[1],
  ): Promise<InventoryPageDto> {
    const locationId = await this.inventory.defaultLocationId();
    const { rows, total } = await this.inventory.stock(locationId, {
      ...extra,
      search: query.search,
      brandCode: query.brandId,
      categoryCode: query.categoryId,
      limit: query.pageSize,
      offset: (query.pageNumber - 1) * query.pageSize,
    });
    return { items: rows.map(toStockDto), totalCount: total };
  }

  async get(variantCode: number): Promise<StockDto> {
    const [row] = await this.rows([variantCode]);
    return toStockDto(row);
  }

  /**
   * Whether variants can be bought, for public code: a status and no
   * quantities. By variant code; unknown or deleted ones are absent.
   */
  async availability(
    variantCodes: number[],
  ): Promise<Map<number, StockStatus>> {
    const locationId = await this.inventory.defaultLocationId();
    const { rows } = await this.inventory.stock(locationId, { variantCodes });
    return new Map(
      rows.map((row) => [row.variantId, stockStatus(row.level ?? NO_STOCK)]),
    );
  }

  /** All or none. A repeated `requestId` changes nothing. */
  async adjust(
    form: AdjustmentsFormDto,
    actorCustomerId: number,
  ): Promise<StockDto[]> {
    form.items.forEach(checkAdjustment);
    const codes = form.items.map((item) => item.variantId);
    if (new Set(codes).size !== codes.length) {
      throw new InventoryException(
        InventoryErrorCode.Invalid,
        'A variant is listed more than once',
      );
    }
    const requestKey = form.requestId ?? null;
    const requestHash = requestKey
      ? createHash('sha256')
          .update(
            JSON.stringify(
              [...form.items]
                .sort((a, b) => a.variantId - b.variantId)
                .map((i) => [i.variantId, i.type, i.quantity]),
            ),
          )
          .digest('hex')
      : null;

    const found = await this.rows(codes);
    const ids = new Map(found.map((row) => [row.variantId, row.variantRowId]));
    // Always locked in the same order, so two adjustments cannot deadlock.
    const items = [...form.items].sort((a, b) =>
      ids.get(a.variantId)! < ids.get(b.variantId)! ? -1 : 1,
    );
    /** Whether this request id was applied before. */
    const replayed = async (tx?: Transaction) => {
      if (!requestKey) return false;
      const earlier = await this.inventory.requestHash(requestKey, tx);
      if (earlier === undefined) return false;
      if (earlier !== requestHash) {
        throw new InventoryException(InventoryErrorCode.RequestConflict);
      }
      return true;
    };

    try {
      await this.transactions.run(async (tx) => {
        if (await replayed(tx)) return;
        const locationId = await this.inventory.defaultLocationId(tx);
        for (const item of items) {
          const key = { variantId: ids.get(item.variantId)!, locationId };
          await this.apply(
            key,
            item,
            {
              type: item.type,
              note: item.note || null,
              actorCustomerId,
              requestKey,
              requestHash,
            },
            tx,
          );
        }
      });
    } catch (error) {
      // The same request sent twice at once: the other one saved it.
      if (!(await replayed())) throw error;
    }
    return (await this.rows(codes)).map(toStockDto);
  }

  async saveSettings(
    variantCode: number,
    form: StockSettingsFormDto,
    actorCustomerId: number,
  ): Promise<StockDto> {
    if (form.backorderLimit != null && !form.allowBackorder) {
      throw new InventoryException(
        InventoryErrorCode.Invalid,
        'backorderLimit needs allowBackorder',
      );
    }
    const [row] = await this.rows([variantCode]);
    await this.transactions.run(async (tx) => {
      const key = {
        variantId: row.variantRowId,
        locationId: await this.inventory.defaultLocationId(tx),
      };
      const level = await this.inventory.lockLevel(key, tx);
      const safetyStock = (form.safetyStockQty ?? 0) - level.safetyStockQty;
      if (safetyStock !== 0) {
        await this.inventory.change(
          key,
          { safetyStock },
          { type: 'SAFETY_STOCK', actorCustomerId },
          tx,
        );
      }
      await this.inventory.saveSettings(
        key,
        {
          lowStockThreshold: form.lowStockThreshold ?? null,
          allowBackorder: form.allowBackorder ?? false,
          backorderLimit: form.backorderLimit ?? null,
        },
        tx,
      );
    });
    return this.get(variantCode);
  }

  async movements(
    variantCode: number,
    pageNumber: number,
    pageSize: number,
  ): Promise<MovementPageDto> {
    const [row] = await this.rows([variantCode]);
    const { rows, total } = await this.inventory.history(
      row.variantRowId,
      pageSize,
      (pageNumber - 1) * pageSize,
    );
    return {
      totalCount: total,
      items: rows.map((movement) => ({
        type: movement.type,
        onHandDelta: movement.onHandDelta,
        reservedDelta: movement.reservedDelta,
        safetyStockDelta: movement.safetyStockDelta,
        onHandAfter: movement.onHandAfter,
        reservedAfter: movement.reservedAfter,
        safetyStockAfter: movement.safetyStockAfter,
        reservationId: movement.reservationCode,
        orderId: movement.orderId,
        actorCustomerId: movement.actorCustomerId,
        note: movement.note,
        createdAt: movement.createdAt.toISOString(),
      })),
    };
  }

  private async apply(
    key: LevelKey,
    item: AdjustmentDto,
    context: MovementContext,
    tx: Transaction,
  ): Promise<void> {
    const level = await this.inventory.lockLevel(key, tx);
    const onHand =
      item.type === 'COUNT' ? item.quantity - level.onHandQty : item.quantity;
    if (!(await this.inventory.change(key, { onHand }, context, tx))) {
      throw new InventoryException(
        InventoryErrorCode.InsufficientStock,
        `Variant ${item.variantId} has ${level.onHandQty} on hand`,
      );
    }
  }

  /** The live variants, in the order asked; 404 if one is unknown. */
  private async rows(variantCodes: number[]): Promise<StockRow[]> {
    const locationId = await this.inventory.defaultLocationId();
    const { rows } = await this.inventory.stock(locationId, { variantCodes });
    return variantCodes.map((code) => {
      const row = rows.find((r) => r.variantId === code);
      if (!row) {
        throw new VariantException(
          VariantErrorCode.VariantNotFound,
          `Variant ${code} not found`,
        );
      }
      return row;
    });
  }
}
