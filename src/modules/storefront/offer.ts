import { effectivePrice } from '../variant-pricing/effective-price.js';
import { toMinor } from '../variant-pricing/money.js';
import {
  availableQty,
  NO_STOCK,
  stockStatus,
  type StockLevel,
} from '../inventory/stock-status.js';
import type { SellableRow } from './storefront.repository.js';

/** What customers are told about stock; never how much there is. */
export const AVAILABILITIES = [
  'IN_STOCK',
  'BACKORDER',
  'OUT_OF_STOCK',
] as const;
export type Availability = (typeof AVAILABILITIES)[number];

export const availabilityOf = (level: StockLevel | null): Availability => {
  const status = stockStatus(level ?? NO_STOCK);
  return status === 'LOW_STOCK' ? 'IN_STOCK' : status;
};

/** Whether this many can be bought now, backorders included. */
export function canSupply(level: StockLevel | null, quantity: number): boolean {
  const stock = level ?? NO_STOCK;
  const available = availableQty(stock);
  if (!stock.allowBackorder) return quantity <= available;
  const { backorderLimit: limit } = stock;
  return limit === null || quantity <= available + limit;
}

/** A variant's price and availability as customers see them. */
export function offerOf({ price, level }: SellableRow, at: Date) {
  const { effectivePrice: amount, onSale } = effectivePrice(price, { at });
  return {
    Price: amount,
    RegularPrice: price.regularPrice,
    OnSale: onSale,
    SaleEndsAt: onSale ? (price.saleEndAt?.toISOString() ?? null) : null,
    Currency: price.currency,
    Availability: availabilityOf(level),
  };
}

const compareMoney = (a: string, b: string): number =>
  Number(toMinor(a) - toMinor(b));

/**
 * A product's figures from its variants (at least one): the cheapest offer,
 * the price range and the best availability.
 */
export function summaryOf(rows: readonly SellableRow[], at: Date) {
  const offers = rows
    .map((row) => offerOf(row, at))
    .sort((a, b) => compareMoney(a.Price, b.Price));
  const [cheapest] = offers;
  const has = (wanted: Availability) =>
    offers.some((offer) => offer.Availability === wanted);
  return {
    Price: cheapest.Price,
    RegularPrice: cheapest.RegularPrice,
    MaxPrice: offers[offers.length - 1].Price,
    OnSale: cheapest.OnSale,
    Currency: cheapest.Currency,
    Availability: has('IN_STOCK')
      ? ('IN_STOCK' as const)
      : has('BACKORDER')
        ? ('BACKORDER' as const)
        : ('OUT_OF_STOCK' as const),
  };
}
