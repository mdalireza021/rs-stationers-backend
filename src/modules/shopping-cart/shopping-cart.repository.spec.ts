import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { shoppingCartItems } from '../../database/schema/cart.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CartOwner } from './cart-owner.js';
import {
  CartLineLimitError,
  GUEST_CART_TTL_MS,
  ShoppingCartRepository,
  type CartLineInput,
} from './shopping-cart.repository.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const CART = ShoppingCartType.ShoppingCart;
const WISH = ShoppingCartType.Wishlist;
const customer: CartOwner = {
  key: 'customer:1',
  customerId: 1,
  deviceId: 'd1',
};
const guest: CartOwner = { key: 'guest:d2', customerId: null, deviceId: 'd2' };
const now = new Date('2026-06-01T12:00:00Z');

const line = (
  productId: number,
  key = '',
  attrs = key ? [{ attributeId: 1, valueIds: [Number(key)] }] : [],
): CartLineInput => ({
  productId,
  attributes: attrs,
  attributesKey: key,
});

describe('ShoppingCartRepository', () => {
  let testDb: TestDatabase;
  let repo: ShoppingCartRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new ShoppingCartRepository(testDb.db);
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(shoppingCartItems);
  });

  describe('addQuantity', () => {
    it('creates a line, then adds to it, returning the new quantity', async () => {
      expect(await repo.addQuantity(customer, CART, line(5), 2, 10, now)).toBe(
        2,
      );
      expect(await repo.addQuantity(customer, CART, line(5), 3, 10, now)).toBe(
        5,
      );
      expect(await repo.findLineQuantity(customer, CART, line(5))).toBe(5);
      expect(await repo.findLineQuantity(customer, CART, line(6))).toBe(0);
    });

    it('keeps lines apart by product, options, list and owner', async () => {
      await repo.addQuantity(customer, CART, line(5), 1, 10, now);
      await repo.addQuantity(customer, CART, line(5, '7'), 1, 10, now);
      await repo.addQuantity(customer, WISH, line(5), 1, 10, now);
      await repo.addQuantity(guest, CART, line(5), 1, 10, now);
      expect(await repo.findByOwner(customer, CART)).toHaveLength(2);
      expect(await repo.findByOwner(customer, WISH)).toHaveLength(1);
      expect(await repo.findByOwner(guest, CART)).toHaveLength(1);
    });

    it('refuses to pass the line maximum, new or existing', async () => {
      await expect(
        repo.addQuantity(customer, CART, line(5), 11, 10, now),
      ).rejects.toBeInstanceOf(CartLineLimitError);
      await repo.addQuantity(customer, CART, line(5), 8, 10, now);
      await expect(
        repo.addQuantity(customer, CART, line(5), 3, 10, now),
      ).rejects.toBeInstanceOf(CartLineLimitError);
      expect(await repo.addQuantity(customer, CART, line(5), 2, 10, now)).toBe(
        10,
      );
    });

    it('never passes the maximum under concurrency', async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 12 }, () =>
          repo.addQuantity(customer, CART, line(5), 1, 5, now),
        ),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      expect(await repo.findLineQuantity(customer, CART, line(5))).toBe(5);
    });

    it('expires a guest list as a whole, never a customer list', async () => {
      await repo.addQuantity(guest, CART, line(1), 1, 10, now);
      await repo.addQuantity(
        guest,
        CART,
        line(2),
        1,
        10,
        new Date(now.getTime() + 1000),
      );
      await repo.addQuantity(customer, CART, line(1), 1, 10, now);
      const rows = await testDb.db.select().from(shoppingCartItems);
      const guestExpiry = rows
        .filter((r) => r.owner === guest.key)
        .map((r) => r.expiresAt?.getTime());
      expect(new Set(guestExpiry)).toEqual(
        new Set([now.getTime() + 1000 + GUEST_CART_TTL_MS]),
      );
      expect(rows.find((r) => r.owner === customer.key)?.expiresAt).toBeNull();
    });
  });

  describe('mergeLine', () => {
    it('fills up to the maximum and never lowers a line above it', async () => {
      const tx = testDb.db as unknown as Transaction;
      expect(
        await repo.mergeLine(customer, CART, line(5), 4, 10, now, tx),
      ).toBe(4);
      expect(
        await repo.mergeLine(customer, CART, line(5), 4, 10, now, tx),
      ).toBe(8);
      expect(
        await repo.mergeLine(customer, CART, line(5), 4, 10, now, tx),
      ).toBe(10);
      expect(await repo.mergeLine(customer, CART, line(5), 4, 3, now, tx)).toBe(
        10,
      );
      expect(
        await repo.mergeLine(customer, CART, line(6), 50, 10, now, tx),
      ).toBe(10);
    });
  });

  describe('lines by id', () => {
    it('finds, sets, takes and deletes a line of the owner only', async () => {
      await repo.addQuantity(customer, CART, line(5), 2, 10, now);
      const [stored] = await repo.findByOwner(customer, CART);
      expect(stored).toMatchObject({ productId: 5, quantity: 2 });
      expect(typeof stored.id).toBe('number');
      expect(await repo.findLine(guest, CART, stored.id)).toBeNull();
      expect(await repo.findLine(customer, WISH, stored.id)).toBeNull();
      expect(await repo.setQuantity(guest, CART, stored.id, 9)).toBe(false);
      expect(await repo.setQuantity(customer, CART, stored.id, 7)).toBe(true);
      expect((await repo.findLine(customer, CART, stored.id))?.quantity).toBe(
        7,
      );
      expect(await repo.takeLine(customer, CART, stored.id)).toMatchObject({
        quantity: 7,
      });
      expect(await repo.takeLine(customer, CART, stored.id)).toBeNull();
      await repo.addQuantity(customer, CART, line(5), 1, 10, now);
      const [again] = await repo.findByOwner(customer, CART);
      expect(await repo.deleteLine(guest, CART, again.id)).toBe(false);
      expect(await repo.deleteLine(customer, CART, again.id)).toBe(true);
    });

    it('lists the lines of one product, oldest first', async () => {
      await repo.addQuantity(customer, CART, line(5, '2'), 1, 10, now);
      await repo.addQuantity(customer, CART, line(6), 1, 10, now);
      await repo.addQuantity(customer, CART, line(5), 1, 10, now);
      const lines = await repo.findProductLines(customer, CART, 5);
      expect(lines.map((l) => l.attributesKey)).toEqual(['2', '']);
      expect(lines[0].attributes).toEqual([{ attributeId: 1, valueIds: [2] }]);
      expect(await repo.hasProduct(customer, CART, 6)).toBe(true);
      expect(await repo.hasProduct(customer, WISH, 6)).toBe(false);
    });
  });

  describe('products without options', () => {
    it('sets and removes the line, leaving one line under concurrency', async () => {
      await Promise.all(
        [1, 2, 3, 4].map((q) =>
          repo.setProductQuantity(customer, CART, 5, q, now),
        ),
      );
      expect(await repo.findByOwner(customer, CART)).toHaveLength(1);
      await repo.deleteProductLine(customer, CART, 5, now);
      await repo.deleteProductLine(customer, CART, 5, now);
      expect(await repo.findByOwner(customer, CART)).toEqual([]);
    });
  });

  describe('counting and clearing', () => {
    it('sums quantities and empties a list', async () => {
      await repo.addQuantity(customer, CART, line(1), 2, 10, now);
      await repo.addQuantity(customer, CART, line(2), 3, 10, now);
      expect(await repo.countProducts(customer, CART)).toBe(5);
      expect(await repo.countProducts(customer, WISH)).toBe(0);
      expect(await repo.deleteByOwner(customer, CART)).toBe(2);
    });

    it('removes checked-out lines only when the cart still matches', async () => {
      await repo.addQuantity(customer, CART, line(1), 2, 10, now);
      await repo.addQuantity(customer, CART, line(2), 3, 10, now);
      const [a, b] = await repo.findByOwner(customer, CART);
      expect(await repo.removeCheckedOutLines(customer, [])).toBe(true);
      expect(
        await repo.removeCheckedOutLines(customer, [
          { id: a.id, quantity: 99 },
        ]),
      ).toBe(false);
      expect(await repo.findByOwner(customer, CART)).toHaveLength(2);
      expect(await repo.removeCheckedOutLines(customer, [a, b])).toBe(true);
      expect(await repo.findByOwner(customer, CART)).toEqual([]);
    });

    it('deletes stale guest lines only', async () => {
      await repo.addQuantity(
        guest,
        CART,
        line(1),
        1,
        10,
        new Date('2026-01-01T00:00:00Z'),
      );
      await repo.addQuantity(
        guest,
        WISH,
        line(1),
        1,
        10,
        new Date('2026-01-01T00:00:00Z'),
      );
      await repo.addQuantity(
        customer,
        CART,
        line(1),
        1,
        10,
        new Date('2026-01-01T00:00:00Z'),
      );
      const before = new Date('2026-03-01T00:00:00Z');
      expect(await repo.deleteGuestLinesBefore(before, WISH)).toBe(1);
      expect(await repo.deleteGuestLinesBefore(before)).toBe(1);
      expect(await repo.findByOwner(customer, CART)).toHaveLength(1);
    });
  });

  describe('findOwnerPage', () => {
    it('lists owners newest first with totals and latest lines, and filters', async () => {
      await repo.addQuantity(customer, CART, line(1), 2, 10, now);
      await repo.addQuantity(customer, CART, line(2), 1, 10, now);
      await repo.addQuantity(guest, CART, line(2), 4, 10, now);
      await repo.addQuantity(customer, WISH, line(9), 1, 10, now);
      // Change times are the database's clock: set them to known days.
      const changed = async (
        owner: string,
        type: ShoppingCartType,
        day: string,
      ) => {
        await testDb.db
          .update(shoppingCartItems)
          .set({ updatedAt: new Date(`2026-05-${day}T00:00:00Z`) })
          .where(
            and(
              eq(shoppingCartItems.owner, owner),
              eq(shoppingCartItems.shoppingCartType, type),
            ),
          );
      };
      await changed(customer.key, CART, '02');
      await changed(guest.key, CART, '03');
      await changed(customer.key, WISH, '04');
      const page = { pageNumber: 1, pageSize: 10 };

      const all = await repo.findOwnerPage({ type: CART }, page);
      expect(all.totalCount).toBe(2);
      expect(all.items.map((o) => o.owner)).toEqual([guest.key, customer.key]);
      expect(all.items[1]).toMatchObject({
        customerId: 1,
        lineCount: 2,
        totalQuantity: 3,
      });
      expect(all.items[1].lines).toHaveLength(2);
      expect(all.items[0].deviceId).toBe('d2');

      expect(
        (await repo.findOwnerPage({ type: CART, ownerType: 'guest' }, page))
          .items,
      ).toHaveLength(1);
      expect(
        (await repo.findOwnerPage({ type: CART, ownerType: 'customer' }, page))
          .items[0].owner,
      ).toBe(customer.key);
      expect(
        (await repo.findOwnerPage({ type: CART, customerId: 1 }, page))
          .totalCount,
      ).toBe(1);
      expect(
        (
          await repo.findOwnerPage({ type: CART, productId: 1 }, page)
        ).items.map((o) => o.owner),
      ).toEqual([customer.key]);
      expect(
        (
          await repo.findOwnerPage(
            { type: CART, updatedFrom: new Date('2026-05-03T00:00:00Z') },
            page,
          )
        ).items,
      ).toHaveLength(1);
      expect(
        (
          await repo.findOwnerPage(
            { type: CART },
            { pageNumber: 2, pageSize: 1 },
          )
        ).items.map((o) => o.owner),
      ).toEqual([customer.key]);
      expect(
        (await repo.findOwnerPage({ type: WISH, productId: 1 }, page)).items,
      ).toEqual([]);
    });
  });
});
