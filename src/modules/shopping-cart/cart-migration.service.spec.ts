import { Test } from '@nestjs/testing';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { DiscountService } from '../discount/discount.service.js';
import { CartMigrationService } from './cart-migration.service.js';
import type { CartOwner } from './cart-owner.js';
import {
  ShoppingCartRepository,
  type StoredCartLine,
} from './shopping-cart.repository.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const CART = ShoppingCartType.ShoppingCart;
const WISHLIST = ShoppingCartType.Wishlist;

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
  const discounts = { mergeCoupons: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    cart.findByOwner.mockImplementation((_owner, type) =>
      Promise.resolve(type === CART ? [sneakers, gone, books] : []),
    );
    cart.mergeLine.mockResolvedValue(1);
    cart.deleteLine.mockResolvedValue(true);
    products.findPublishedByIds.mockResolvedValue([sneaker(), notebook()]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CartMigrationService,
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountService, useValue: discounts },
      ],
    }).compile();
    service = moduleRef.get(CartMigrationService);
  });

  it("merges each guest line into the customer's cart, within the product's maximum", async () => {
    await expect(service.migrate(guest, customer, now)).resolves.toBe(2);

    expect(cart.findByOwner.mock.calls).toEqual([
      [guest, CART],
      [guest, WISHLIST],
    ]);
    expect(products.findPublishedByIds).toHaveBeenCalledWith([1001, 404, 1002]);
    expect(cart.mergeLine.mock.calls).toEqual([
      [customer, CART, sneakers, 12, 10, now],
      [customer, CART, books, 3, 100, now],
    ]);
  });

  it('deletes every guest line, dropping those of products no longer sold', async () => {
    await service.migrate(guest, customer, now);

    expect(cart.deleteLine.mock.calls).toEqual([
      [guest, CART, sneakers.id, now],
      [guest, CART, gone.id, now],
      [guest, CART, books.id, now],
    ]);
  });

  it("merges the guest's wishlist into the customer's wishlist", async () => {
    cart.findByOwner.mockImplementation((_owner, type) =>
      Promise.resolve(type === WISHLIST ? [books, gone] : [sneakers]),
    );

    await expect(service.migrate(guest, customer, now)).resolves.toBe(2);
    expect(cart.mergeLine.mock.calls).toEqual([
      [customer, CART, sneakers, 12, 10, now],
      [customer, WISHLIST, books, 3, 100, now],
    ]);
    expect(cart.deleteLine.mock.calls).toEqual([
      [guest, CART, sneakers.id, now],
      [guest, WISHLIST, books.id, now],
      [guest, WISHLIST, gone.id, now],
    ]);
  });

  it('keeps the lines not yet merged when merging fails part-way', async () => {
    const failure = new Error('connection lost');
    cart.mergeLine.mockResolvedValueOnce(10).mockRejectedValueOnce(failure);

    await expect(service.migrate(guest, customer, now)).rejects.toBe(failure);
    expect(cart.deleteLine.mock.calls).toEqual([
      [guest, CART, sneakers.id, now],
      [guest, CART, gone.id, now],
    ]);
  });

  it('does nothing for an empty guest cart and wishlist', async () => {
    cart.findByOwner.mockResolvedValue([]);

    await expect(service.migrate(guest, customer, now)).resolves.toBe(0);
    expect(cart.findByOwner).toHaveBeenCalledTimes(2);
    expect(products.findPublishedByIds).not.toHaveBeenCalled();
    expect(cart.mergeLine).not.toHaveBeenCalled();
  });

  it("moves the guest's coupon codes too", async () => {
    await service.migrate(guest, customer, now);
    expect(discounts.mergeCoupons).toHaveBeenCalledWith(guest, customer, now);
  });

  it('does nothing when both carts are the same', async () => {
    await expect(service.migrate(customer, customer, now)).resolves.toBe(0);
    expect(cart.findByOwner).not.toHaveBeenCalled();
  });
});
