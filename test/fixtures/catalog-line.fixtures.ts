import { vi } from 'vitest';
import { OrderStockService } from '../../src/modules/inventory/order-stock.service.js';
import { CatalogLineRepository } from '../../src/modules/catalog-lines/catalog-line.repository.js';

/** The new catalog for tests of old-catalog carts and orders: no variants. */
export const noVariants = [
  {
    provide: CatalogLineRepository,
    useValue: {
      byRowIds: vi.fn(() => Promise.resolve([])),
      byCodes: vi.fn(() => Promise.resolve([])),
      lockByCodes: vi.fn(() => Promise.resolve([])),
    },
  },
  {
    provide: OrderStockService,
    useValue: {
      newReservationCode: vi.fn(() => Promise.resolve(1)),
      expireOverdue: vi.fn(() => Promise.resolve(0)),
      hold: vi.fn(),
      release: vi.fn(),
      consume: vi.fn(),
      takeBack: vi.fn(),
    },
  },
];
