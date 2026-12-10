import {
  availableQty,
  NO_STOCK,
  stockStatus,
  type StockLevel,
} from './stock-status.js';

const level = (change: Partial<StockLevel>): StockLevel => ({
  ...NO_STOCK,
  ...change,
});

describe('stock status', () => {
  it('takes reserved and safety stock off what is on hand', () => {
    expect(
      availableQty(level({ onHandQty: 10, reservedQty: 3, safetyStockQty: 2 })),
    ).toBe(5);
    expect(stockStatus(level({ onHandQty: 2, safetyStockQty: 2 }))).toBe(
      'OUT_OF_STOCK',
    );
  });

  it('is low at or below the threshold', () => {
    const at = (onHandQty: number) =>
      stockStatus(level({ onHandQty, lowStockThreshold: 5 }));
    expect(at(6)).toBe('IN_STOCK');
    expect(at(5)).toBe('LOW_STOCK');
    expect(at(0)).toBe('OUT_OF_STOCK');
  });

  it('is on backorder until the limit is used up', () => {
    const at = (reservedQty: number, backorderLimit: number | null) =>
      stockStatus(level({ reservedQty, backorderLimit, allowBackorder: true }));
    expect(at(100, null)).toBe('BACKORDER');
    expect(at(2, 3)).toBe('BACKORDER');
    expect(at(3, 3)).toBe('OUT_OF_STOCK');
  });
});
