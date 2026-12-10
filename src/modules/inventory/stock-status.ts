import { sql, type SQL } from 'drizzle-orm';
import { catalogInventoryLevels as levels } from '../../database/schema/product-catalog.js';

export const STOCK_STATUSES = [
  'IN_STOCK',
  'LOW_STOCK',
  'BACKORDER',
  'OUT_OF_STOCK',
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export interface StockLevel {
  onHandQty: number;
  reservedQty: number;
  safetyStockQty: number;
  lowStockThreshold: number | null;
  allowBackorder: boolean;
  backorderLimit: number | null;
}

/** What a variant without a stock record has. */
export const NO_STOCK: StockLevel = {
  onHandQty: 0,
  reservedQty: 0,
  safetyStockQty: 0,
  lowStockThreshold: null,
  allowBackorder: false,
  backorderLimit: null,
};

export const availableQty = (level: StockLevel): number =>
  level.onHandQty - level.reservedQty - level.safetyStockQty;

export function stockStatus(level: StockLevel): StockStatus {
  const available = availableQty(level);
  if (available > 0) {
    const { lowStockThreshold: threshold } = level;
    return threshold !== null && available <= threshold
      ? 'LOW_STOCK'
      : 'IN_STOCK';
  }
  const { allowBackorder, backorderLimit: limit } = level;
  return allowBackorder && (limit === null || available > -limit)
    ? 'BACKORDER'
    : 'OUT_OF_STOCK';
}

const AVAILABLE = sql`coalesce(${levels.availableQty}, 0)`;

/** `stockStatus` for filtering in the database; keep the two alike. */
export const STOCK_STATUS_SQL: SQL<StockStatus> = sql<StockStatus>`case
  when ${AVAILABLE} > 0 then
    case when ${AVAILABLE} <= ${levels.lowStockThreshold} then 'LOW_STOCK' else 'IN_STOCK' end
  when coalesce(${levels.allowBackorder}, false)
    and (${levels.backorderLimit} is null or ${AVAILABLE} > -${levels.backorderLimit}) then 'BACKORDER'
  else 'OUT_OF_STOCK'
end`;
