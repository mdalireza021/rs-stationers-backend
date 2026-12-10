import { Test } from '@nestjs/testing';
import { TransactionRunner } from '../../database/transaction-runner.js';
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
import { noVariants } from '../../../test/fixtures/catalog-line.fixtures.js';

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
  id: number,
  productId: number,
  quantity: number,
): StoredCartLine => ({
  id,
  productId,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity,
});
const sneakers = line(201, 1001, 12);
const books = line(202, 1002, 3);
const gone = line(203, 404, 1);

/** Stands in for a transaction's session; each transaction gets its own. */
type FakeSession = { transaction: number };

describe('CartMigrationService', () => {
  let service: CartMigrationService;
  const cart = {
    findByOwner: vi.fn(),
    takeLine: vi.fn(),
    mergeLine: vi.fn(),
  };
  const products = { findPublishedByIds: vi.fn() };
  const discounts = { mergeCoupons: vi.fn() };
  let transactionCount = 0;
  const transactions = {
    run: vi.fn((work: (session: FakeSession) => Promise<unknown>) =>
      work({ transaction: ++transactionCount }),
    ),
  };
  const session = (transaction: number) => ({ transaction });

  beforeEach(async () => {
    vi.clearAllMocks();
    transactionCount = 0;
    cart.findByOwner.mockImplementation((_owner, type) =>
      Promise.resolve(type === CART ? [sneakers, gone, books] : []),
    );
    // Each line is still in the guest's list, as read.
    cart.takeLine.mockImplementation(
      (_owner: CartOwner, type: ShoppingCartType, id: number) =>
        Promise.resolve(
          [sneakers, books, gone].find((candidate) => candidate.id === id) ??
            null,
        ),
    );
    cart.mergeLine.mockResolvedValue(1);
    products.findPublishedByIds.mockResolvedValue([sneaker(), notebook()]);
    discounts.mergeCoupons.mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ...noVariants,
        CartMigrationService,
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountService, useValue: discounts },
        { provide: TransactionRunner, useValue: transactions },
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
      [customer, CART, sneakers, 12, 10, now, session(1)],
      [customer, CART, books, 3, 100, now, session(3)],
    ]);
  });

  it('takes each guest line in the transaction that merges it, dropping those of products no longer sold', async () => {
    await service.migrate(guest, customer, now);

    expect(transactions.run).toHaveBeenCalledTimes(3);
    expect(cart.takeLine.mock.calls).toEqual([
      [guest, CART, sneakers.id, session(1)],
      [guest, CART, gone.id, session(2)],
      [guest, CART, books.id, session(3)],
    ]);
  });

  it('merges only the lines it took, never one a concurrent sign-in took first', async () => {
    cart.takeLine.mockImplementation(
      (_owner: CartOwner, _type: ShoppingCartType, id: number) =>
        Promise.resolve(id === books.id ? { ...books, quantity: 5 } : null),
    );

    await expect(service.migrate(guest, customer, now)).resolves.toBe(1);
    // The quantity it took, which may have changed since it was read.
    expect(cart.mergeLine.mock.calls).toEqual([
      [customer, CART, { ...books, quantity: 5 }, 5, 100, now, session(3)],
    ]);
  });

  it("merges the guest's wishlist into the customer's wishlist", async () => {
    cart.findByOwner.mockImplementation((_owner, type) =>
      Promise.resolve(type === WISHLIST ? [books, gone] : [sneakers]),
    );

    await expect(service.migrate(guest, customer, now)).resolves.toBe(2);
    expect(cart.mergeLine.mock.calls).toEqual([
      [customer, CART, sneakers, 12, 10, now, session(1)],
      [customer, WISHLIST, books, 3, 100, now, session(2)],
    ]);
    expect(cart.takeLine.mock.calls).toEqual([
      [guest, CART, sneakers.id, session(1)],
      [guest, WISHLIST, books.id, session(2)],
      [guest, WISHLIST, gone.id, session(3)],
    ]);
  });

  it('stops at a failure, leaving the lines not yet moved for the next sign-in', async () => {
    const failure = new Error('connection lost');
    cart.mergeLine.mockResolvedValueOnce(10).mockRejectedValueOnce(failure);

    await expect(service.migrate(guest, customer, now)).rejects.toBe(failure);
    // The failed transaction is rolled back, giving its line back to the guest.
    expect(cart.takeLine).toHaveBeenCalledTimes(3);
    expect(transactions.run).toHaveBeenCalledTimes(3);
    expect(discounts.mergeCoupons).not.toHaveBeenCalled();
  });

  it('does nothing for an empty guest cart and wishlist', async () => {
    cart.findByOwner.mockResolvedValue([]);

    await expect(service.migrate(guest, customer, now)).resolves.toBe(0);
    expect(cart.findByOwner).toHaveBeenCalledTimes(2);
    expect(products.findPublishedByIds).not.toHaveBeenCalled();
    expect(transactions.run).not.toHaveBeenCalled();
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
