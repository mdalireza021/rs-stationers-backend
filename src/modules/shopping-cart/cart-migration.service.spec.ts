import { Test } from '@nestjs/testing';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CartMigrationService } from './cart-migration.service.js';
import type { CartOwner } from './cart-owner.js';
import {
  ShoppingCartRepository,
  type StoredCartLine,
} from './shopping-cart.repository.js';

const guest: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const customer: CartOwner = {
  key: 'customer:7',
  customerId: 7,
  deviceId: 'device-1',
};
const now = new Date('2026-12-04T12:00:00Z');

const line = (
  id: string,
  productId: number,
  quantity: number,
): StoredCartLine => ({
  id,
  productId,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity,
});
const sneakers = line('6750a1b2c3d4e5f601234561', 1001, 12);
const books = line('6750a1b2c3d4e5f601234562', 1002, 3);
const gone = line('6750a1b2c3d4e5f601234563', 404, 1);

describe('CartMigrationService', () => {
  let service: CartMigrationService;
  const cart = {
    findByOwner: vi.fn(),
    mergeLine: vi.fn(),
    deleteLine: vi.fn(),
  };
  const products = { findPublishedByIds: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    cart.findByOwner.mockResolvedValue([sneakers, gone, books]);
    cart.mergeLine.mockResolvedValue(1);
    cart.deleteLine.mockResolvedValue(true);
    products.findPublishedByIds.mockResolvedValue([sneaker(), notebook()]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CartMigrationService,
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ProductRepository, useValue: products },
      ],
    }).compile();
    service = moduleRef.get(CartMigrationService);
  });

  it("merges each guest line into the customer's cart, within the product's maximum", async () => {
    await expect(service.migrate(guest, customer, now)).resolves.toBe(2);

    expect(cart.findByOwner).toHaveBeenCalledWith(guest);
    expect(products.findPublishedByIds).toHaveBeenCalledWith([1001, 404, 1002]);
    expect(cart.mergeLine.mock.calls).toEqual([
      [customer, sneakers, 12, 10, now],
      [customer, books, 3, 100, now],
    ]);
  });

  it('deletes every guest line, dropping those of products no longer sold', async () => {
    await service.migrate(guest, customer, now);

    expect(cart.deleteLine.mock.calls).toEqual([
      [guest, sneakers.id, now],
      [guest, gone.id, now],
      [guest, books.id, now],
    ]);
  });

  it('keeps the lines not yet merged when merging fails part-way', async () => {
    const failure = new Error('connection lost');
    cart.mergeLine.mockResolvedValueOnce(10).mockRejectedValueOnce(failure);

    await expect(service.migrate(guest, customer, now)).rejects.toBe(failure);
    expect(cart.deleteLine.mock.calls).toEqual([
      [guest, sneakers.id, now],
      [guest, gone.id, now],
    ]);
  });

  it('does nothing for an empty guest cart', async () => {
    cart.findByOwner.mockResolvedValue([]);

    await expect(service.migrate(guest, customer, now)).resolves.toBe(0);
    expect(products.findPublishedByIds).not.toHaveBeenCalled();
    expect(cart.mergeLine).not.toHaveBeenCalled();
  });

  it('does nothing when both carts are the same', async () => {
    await expect(service.migrate(customer, customer, now)).resolves.toBe(0);
    expect(cart.findByOwner).not.toHaveBeenCalled();
  });
});
