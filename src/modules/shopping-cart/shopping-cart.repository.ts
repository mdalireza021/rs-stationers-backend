import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { shoppingCartItems as items } from '../../database/schema/cart.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { AttributeSelection } from '../catalog/product-variant.resolver.js';
import type { CartOwner } from './cart-owner.js';
import type { ShoppingCartItem } from './schemas/shopping-cart-item.schema.js';
import { ShoppingCartType } from './shopping-cart-type.js';

/** The database, or the transaction a caller is running. */
type Executor = Database | Transaction;

/** How long an untouched guest cart or wishlist is kept. */
export const GUEST_CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * What to add: an old-catalog product with a resolved attribute selection, or
 * a new-catalog variant (`variantRowId`, with `productId` 0).
 */
export interface CartLineInput {
  productId: number;
  variantRowId?: string | null;
  attributes: AttributeSelection[];
  attributesKey: string;
}

/** A line in a cart or wishlist, as stored. `id` is the public item id. */
export interface StoredCartLine extends CartLineInput {
  id: number;
  quantity: number;
}

/** The most lines of one owner's list the admin list shows. */
export const MAX_OWNER_LINES = 50;

/** Filters of the admin list of carts or wishlists, one entry per owner. */
export interface CartOwnerQuery {
  type: ShoppingCartType;
  /** Customers' lists only (or guests'). */
  ownerType?: 'customer' | 'guest';
  customerId?: number;
  /** Lists holding this product. */
  productId?: number;
  /** Lists last changed in this range, both ends included. */
  updatedFrom?: Date;
  updatedTo?: Date;
}

/** A stored line with when it was added and last changed. */
export interface DatedCartLine extends StoredCartLine {
  createdAt: Date;
  updatedAt: Date;
}

/** One owner's list for the admin list. */
export interface CartOwnerList {
  /** `customer:<customerId>` or `guest:<deviceId>`. */
  owner: string;
  customerId: number | null;
  deviceId: string | null;
  lineCount: number;
  totalQuantity: number;
  /** When a line last changed. */
  updatedAt: Date;
  /** The `MAX_OWNER_LINES` lines changed last, newest first. */
  lines: DatedCartLine[];
}

/** What tells one line of a list from another. */
type LineIdentity = Pick<
  CartLineInput,
  'productId' | 'attributesKey' | 'variantRowId'
>;

/** The unique index an upsert of this line runs into. */
const lineConflict = (line: LineIdentity) =>
  line.variantRowId
    ? {
        target: [items.owner, items.shoppingCartType, items.productVariantId],
        targetWhere: sql`${items.productVariantId} is not null`,
      }
    : {
        target: [
          items.owner,
          items.shoppingCartType,
          items.productId,
          items.attributesKey,
        ],
      };

/** Adding would take the line above the quantity allowed for one line. */
export class CartLineLimitError extends Error {
  constructor(readonly maxQuantity: number) {
    super(`A cart line may hold at most ${maxQuantity}`);
  }
}

const toStoredLine = (
  item: Pick<
    ShoppingCartItem,
    | 'id'
    | 'productId'
    | 'productVariantId'
    | 'attributes'
    | 'attributesKey'
    | 'quantity'
  >,
): StoredCartLine => ({
  id: item.id,
  productId: item.productId ?? 0,
  ...(item.productVariantId ? { variantRowId: item.productVariantId } : {}),
  attributes: item.attributes.map(({ attributeId, valueIds }) => ({
    attributeId,
    valueIds: [...valueIds],
  })),
  attributesKey: item.attributesKey,
  quantity: item.quantity,
});

const LINE_ORDER = [asc(items.createdAt), asc(items.id)];

/**
 * PostgreSQL access for the lines of shopping carts and wishlists. Every
 * method works on one list: the owner's cart or wishlist (`type`). Returns
 * plain objects.
 */
@Injectable()
export class ShoppingCartRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The quantity of this line in the owner's list; 0 when there is none. */
  async findLineQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: LineIdentity,
    executor: Executor = this.db,
  ): Promise<number> {
    const [item] = await executor
      .select({ quantity: items.quantity })
      .from(items)
      .where(this.lineFilter(owner, type, line));
    return item?.quantity ?? 0;
  }

  /**
   * Adds `quantity` to the line, creating it if needed, in one atomic write,
   * and returns the line's new quantity. Safe under concurrent requests: an
   * existing line is only updated while the result stays within
   * `maxLineQuantity`. A guest's whole list then expires GUEST_CART_TTL_MS
   * after this change. With a transaction it is part of that transaction.
   * @throws CartLineLimitError when the line would exceed `maxLineQuantity`.
   */
  async addQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date = new Date(),
    executor: Executor = this.db,
  ): Promise<number> {
    if (quantity > maxLineQuantity) {
      throw new CartLineLimitError(maxLineQuantity);
    }

    const expiresAt = this.expiryOf(owner, now);
    const [saved] = await executor
      .insert(items)
      .values(this.newLine(owner, type, line, quantity, expiresAt))
      .onConflictDoUpdate({
        ...lineConflict(line),
        set: {
          quantity: sql`${items.quantity} + ${quantity}`,
          expiresAt,
          updatedAt: now,
        },
        setWhere: lte(items.quantity, maxLineQuantity - quantity),
      })
      .returning({ quantity: items.quantity });
    if (!saved) throw new CartLineLimitError(maxLineQuantity);
    await this.renewGuestList(owner, type, expiresAt, executor);
    return saved.quantity;
  }

  /**
   * Moves `quantity` into the owner's line for the same product and values,
   * or creates it, as when a guest signs in. A line that would go over
   * `maxLineQuantity` is filled up to it instead, and one already above it
   * (after the product's maximum was lowered) is not lowered. Returns the
   * line's new quantity. One atomic upsert, so a concurrent change to the
   * line is never lost.
   */
  async mergeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date,
    executor: Executor = this.db,
  ): Promise<number> {
    const expiresAt = this.expiryOf(owner, now);
    const [saved] = await executor
      .insert(items)
      .values(
        this.newLine(
          owner,
          type,
          line,
          Math.max(0, Math.min(quantity, maxLineQuantity)),
          expiresAt,
        ),
      )
      .onConflictDoUpdate({
        ...lineConflict(line),
        set: {
          quantity: sql`greatest(${items.quantity}, least(${items.quantity} + ${quantity}, ${maxLineQuantity}))`,
          expiresAt,
          updatedAt: now,
        },
      })
      .returning({ quantity: items.quantity });
    await this.renewGuestList(owner, type, expiresAt, executor);
    return saved.quantity;
  }

  /**
   * Removes the line from the owner's list and returns it, so the caller can
   * move it elsewhere in the same transaction. Null when the list does not
   * have it (any more): another request took it first.
   */
  async takeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: number,
    executor: Executor = this.db,
  ): Promise<StoredCartLine | null> {
    const [item] = await executor
      .delete(items)
      .where(and(eq(items.id, lineId), this.listFilter(owner, type)))
      .returning();
    return item ? toStoredLine(item) : null;
  }

  /** The owner's lines of one product, with any values, oldest first. */
  async findProductLines(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
    executor: Executor = this.db,
  ): Promise<StoredCartLine[]> {
    const found = await executor
      .select()
      .from(items)
      .where(and(this.listFilter(owner, type), eq(items.productId, productId)))
      .orderBy(...LINE_ORDER);
    return found.map(toStoredLine);
  }

  /** The lines of the owner's list, oldest first. */
  async findByOwner(
    owner: CartOwner,
    type: ShoppingCartType,
  ): Promise<StoredCartLine[]> {
    const found = await this.db
      .select()
      .from(items)
      .where(this.listFilter(owner, type))
      .orderBy(...LINE_ORDER);
    return found.map(toStoredLine);
  }

  /**
   * A page of carts or wishlists, one entry per owner, most recently changed
   * first, each with its `MAX_OWNER_LINES` latest lines.
   */
  async findOwnerPage(
    query: CartOwnerQuery,
    page: PageRequest,
  ): Promise<Page<CartOwnerList>> {
    const match: (SQL | undefined)[] = [eq(items.shoppingCartType, query.type)];
    if (query.customerId !== undefined) {
      match.push(eq(items.customerId, query.customerId));
    } else if (query.ownerType === 'customer') {
      match.push(isNotNull(items.customerId));
    } else if (query.ownerType === 'guest') {
      match.push(isNull(items.customerId));
    }

    const lastChange = max(items.updatedAt);
    const groups = this.db
      .select({
        owner: items.owner,
        customerId: max(items.customerId).as('customer_id'),
        deviceId: max(items.deviceId).as('device_id'),
        updatedAt: lastChange.as('updated_at'),
        lineCount: sql<number>`count(*)::int`.as('line_count'),
        totalQuantity: sql<number>`sum(${items.quantity})::int`.as(
          'total_quantity',
        ),
      })
      .from(items)
      .where(and(...match))
      .groupBy(items.owner)
      .having(
        and(
          query.productId === undefined
            ? undefined
            : sql`bool_or(${items.productId} = ${query.productId})`,
          query.updatedFrom ? gte(lastChange, query.updatedFrom) : undefined,
          query.updatedTo ? lte(lastChange, query.updatedTo) : undefined,
        ),
      )
      .as('groups');

    const [owners, [total]] = await Promise.all([
      this.db
        .select()
        .from(groups)
        .orderBy(desc(groups.updatedAt), asc(groups.owner))
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(groups),
    ]);
    if (owners.length === 0) return { items: [], totalCount: total.value };

    const lines = await this.db
      .select()
      .from(items)
      .where(
        and(
          eq(items.shoppingCartType, query.type),
          inArray(
            items.owner,
            owners.map((o) => o.owner),
          ),
        ),
      )
      .orderBy(desc(items.updatedAt), asc(items.id));
    const byOwner = new Map<string, typeof lines>();
    for (const line of lines) {
      byOwner.set(line.owner, [...(byOwner.get(line.owner) ?? []), line]);
    }

    return {
      items: owners.map((o) => ({
        owner: o.owner,
        customerId: o.customerId,
        deviceId: o.deviceId,
        lineCount: o.lineCount,
        totalQuantity: o.totalQuantity,
        updatedAt: o.updatedAt as Date,
        lines: (byOwner.get(o.owner) ?? [])
          .slice(0, MAX_OWNER_LINES)
          .map((line) => ({
            ...toStoredLine(line),
            createdAt: line.createdAt,
            updatedAt: line.updatedAt,
          })),
      })),
      totalCount: total.value,
    };
  }

  /**
   * Deletes the guest lines (of one list, or both) untouched since `before`
   * and returns how many. A guest line's expiry is pushed back by
   * `GUEST_CART_TTL_MS` on every change to its list, so this is the lines
   * expiring before `before + GUEST_CART_TTL_MS`.
   */
  async deleteGuestLinesBefore(
    before: Date,
    type?: ShoppingCartType,
  ): Promise<number> {
    const deleted = await this.db
      .delete(items)
      .where(
        and(
          isNull(items.customerId),
          lt(items.expiresAt, new Date(before.getTime() + GUEST_CART_TTL_MS)),
          type ? eq(items.shoppingCartType, type) : undefined,
        ),
      )
      .returning({ id: items.id });
    return deleted.length;
  }

  /** The line with this id, if it is in the owner's list. */
  async findLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: number,
    executor: Executor = this.db,
  ): Promise<StoredCartLine | null> {
    const [item] = await executor
      .select()
      .from(items)
      .where(and(eq(items.id, lineId), this.listFilter(owner, type)));
    return item ? toStoredLine(item) : null;
  }

  /**
   * Sets the quantity of a line in the owner's list. Returns false when the
   * owner's list has no such line.
   */
  async setQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: number,
    quantity: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const updated = await this.db
      .update(items)
      .set({ quantity })
      .where(and(eq(items.id, lineId), this.listFilter(owner, type)))
      .returning({ id: items.id });
    if (updated.length === 0) return false;
    await this.renewGuestList(owner, type, this.expiryOf(owner, now));
    return true;
  }

  /**
   * Sets the quantity of the owner's line of a product without options,
   * creating the line if needed, in one atomic write. Concurrent requests
   * leave one line, with the quantity of the last.
   */
  async setProductQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
    quantity: number,
    now: Date = new Date(),
  ): Promise<void> {
    const line = { productId, attributes: [], attributesKey: '' };
    const expiresAt = this.expiryOf(owner, now);
    await this.db
      .insert(items)
      .values(this.newLine(owner, type, line, quantity, expiresAt))
      .onConflictDoUpdate({
        target: [
          items.owner,
          items.shoppingCartType,
          items.productId,
          items.attributesKey,
        ],
        set: { quantity, expiresAt, updatedAt: now },
      });
    await this.renewGuestList(owner, type, expiresAt);
  }

  /**
   * Removes the owner's line of a product without options. Succeeds when
   * there is none.
   */
  async deleteProductLine(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
    now: Date = new Date(),
  ): Promise<void> {
    await this.db
      .delete(items)
      .where(this.lineFilter(owner, type, { productId, attributesKey: '' }));
    await this.renewGuestList(owner, type, this.expiryOf(owner, now));
  }

  /**
   * Removes a line from the owner's list. Returns false when the owner's list
   * has no such line.
   */
  async deleteLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const deleted = await this.db
      .delete(items)
      .where(and(eq(items.id, lineId), this.listFilter(owner, type)))
      .returning({ id: items.id });
    if (deleted.length === 0) return false;
    await this.renewGuestList(owner, type, this.expiryOf(owner, now));
    return true;
  }

  /** Empties the owner's list and returns how many lines it had. */
  async deleteByOwner(
    owner: CartOwner,
    type: ShoppingCartType,
  ): Promise<number> {
    const deleted = await this.db
      .delete(items)
      .where(this.listFilter(owner, type))
      .returning({ id: items.id });
    return deleted.length;
  }

  /**
   * Removes the cart lines an order was placed for, in the quantities it was
   * placed for. False, removing nothing, unless every one of them is still
   * in the owner's cart with that quantity: the cart changed since checkout
   * read it (or another checkout took the lines), so the caller must abort.
   */
  async removeCheckedOutLines(
    owner: CartOwner,
    lines: readonly Pick<StoredCartLine, 'id' | 'quantity'>[],
    executor: Executor = this.db,
  ): Promise<boolean> {
    if (lines.length === 0) return true;
    const where = and(
      this.listFilter(owner, ShoppingCartType.ShoppingCart),
      or(
        ...lines.map((line) =>
          and(eq(items.id, line.id), eq(items.quantity, line.quantity)),
        ),
      ),
    );
    const [matching] = await executor
      .select({ value: count() })
      .from(items)
      .where(where);
    if (matching.value !== lines.length) return false;
    const deleted = await executor
      .delete(items)
      .where(where)
      .returning({ id: items.id });
    return deleted.length === lines.length;
  }

  /** Whether the owner's list has the product, with any values. */
  async hasProduct(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
  ): Promise<boolean> {
    const found = await this.db
      .select({ id: items.id })
      .from(items)
      .where(and(this.listFilter(owner, type), eq(items.productId, productId)))
      .limit(1);
    return found.length > 0;
  }

  /** The number of items in the owner's list: the sum of line quantities. */
  async countProducts(
    owner: CartOwner,
    type: ShoppingCartType,
    executor: Executor = this.db,
  ): Promise<number> {
    const [result] = await executor
      .select({ total: sql<number>`coalesce(sum(${items.quantity}), 0)::int` })
      .from(items)
      .where(this.listFilter(owner, type));
    return result.total;
  }

  /** When a guest's list expires after a change now; customer lists never do. */
  private expiryOf(owner: CartOwner, now: Date): Date | null {
    return owner.customerId === null
      ? new Date(now.getTime() + GUEST_CART_TTL_MS)
      : null;
  }

  /**
   * Renews every line of a guest's list, so it expires as a whole and not
   * one line at a time. Nothing to do for a customer's list.
   */
  private async renewGuestList(
    owner: CartOwner,
    type: ShoppingCartType,
    expiresAt: Date | null,
    executor: Executor = this.db,
  ): Promise<void> {
    if (!expiresAt) return;
    await executor
      .update(items)
      .set({ expiresAt })
      .where(this.listFilter(owner, type));
  }

  /** Every line of the owner's list. */
  private listFilter(owner: CartOwner, type: ShoppingCartType): SQL {
    return and(
      eq(items.owner, owner.key),
      eq(items.shoppingCartType, type),
    ) as SQL;
  }

  /** The owner's line for this product and values, in the unique index's order. */
  private lineFilter(
    owner: CartOwner,
    type: ShoppingCartType,
    line: LineIdentity,
  ): SQL {
    return and(
      this.listFilter(owner, type),
      line.variantRowId
        ? eq(items.productVariantId, line.variantRowId)
        : and(
            eq(items.productId, line.productId),
            eq(items.attributesKey, line.attributesKey),
          ),
    ) as SQL;
  }

  /** A line as inserted: its owner, list and what the customer picked. */
  private newLine(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    expiresAt: Date | null,
  ) {
    return {
      owner: owner.key,
      shoppingCartType: type,
      customerId: owner.customerId,
      deviceId: owner.deviceId,
      productId: line.variantRowId ? null : line.productId,
      productVariantId: line.variantRowId ?? null,
      attributes: line.attributes,
      attributesKey: line.attributesKey,
      quantity,
      expiresAt,
    };
  }
}
