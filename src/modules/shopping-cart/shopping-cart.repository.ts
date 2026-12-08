import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type ClientSession,
  type Model,
  mongo,
  type PipelineStage,
  type Types,
} from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import type { AttributeSelection } from '../catalog/product-variant.resolver.js';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartItem } from './schemas/shopping-cart-item.schema.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const DUPLICATE_KEY_ERROR = 11000;

/** How long an untouched guest cart or wishlist is kept. */
export const GUEST_CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** What to add: a product with a resolved attribute selection. */
export interface CartLineInput {
  productId: number;
  attributes: AttributeSelection[];
  attributesKey: string;
}

/** A line in a cart or wishlist, as stored. `id` is its MongoDB `_id` as hex. */
export interface StoredCartLine extends CartLineInput {
  id: string;
  quantity: number;
}

type CartItemRecord = ShoppingCartItem & { _id: Types.ObjectId };

const toStoredLine = (item: CartItemRecord): StoredCartLine => ({
  id: item._id.toHexString(),
  productId: item.productId,
  attributes: item.attributes.map(({ attributeId, valueIds }) => ({
    attributeId,
    valueIds: [...valueIds],
  })),
  attributesKey: item.attributesKey,
  quantity: item.quantity,
});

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

type OwnerListRecord = Omit<CartOwnerList, 'owner' | 'lines'> & {
  _id: string;
  lines: (Omit<DatedCartLine, 'id'> & { id: Types.ObjectId })[];
};

/** Adding would take the line above the quantity allowed for one line. */
export class CartLineLimitError extends Error {
  constructor(readonly maxQuantity: number) {
    super(`A cart line may hold at most ${maxQuantity}`);
  }
}

/**
 * MongoDB access for the lines of shopping carts and wishlists. Every method
 * works on one list: the owner's cart or wishlist (`type`). Returns plain
 * objects, not documents.
 */
@Injectable()
export class ShoppingCartRepository {
  constructor(
    @InjectModel(ShoppingCartItem.name)
    private readonly items: Model<ShoppingCartItem>,
  ) {}

  /** The quantity of this line in the owner's list; 0 when there is none. */
  async findLineQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
    session?: ClientSession,
  ): Promise<number> {
    const filter = this.lineFilter(owner, type, line);
    const item = await (
      session
        ? this.items.findOne(filter, null, { session })
        : this.items.findOne(filter)
    )
      .select({ quantity: 1 })
      .lean<Pick<ShoppingCartItem, 'quantity'>>()
      .exec();
    return item?.quantity ?? 0;
  }

  /**
   * Adds `quantity` to the line, creating it if needed, in one atomic write,
   * and returns the line's new quantity. Safe under concurrent requests: the
   * filter only matches while the result stays within `maxLineQuantity`;
   * otherwise the upsert collides with the unique line index. A guest's whole
   * list then expires GUEST_CART_TTL_MS after this change. With `session` it
   * is part of that transaction.
   * @throws CartLineLimitError when the line would exceed `maxLineQuantity`.
   */
  async addQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date = new Date(),
    session?: ClientSession,
  ): Promise<number> {
    if (quantity > maxLineQuantity) {
      throw new CartLineLimitError(maxLineQuantity);
    }

    const expiresAt = this.expiryOf(owner, now);
    const lineQuantity = await this.incrementLine(
      owner,
      type,
      line,
      quantity,
      maxLineQuantity,
      expiresAt,
      session,
    );
    await this.renewGuestList(owner, type, expiresAt, session);
    return lineQuantity;
  }

  /**
   * Moves `quantity` into the owner's line for the same product and values,
   * or creates it, as when a guest signs in. A line that would go over
   * `maxLineQuantity` is filled up to it instead, and one already above it
   * (after the product's maximum was lowered) is not lowered. Returns the
   * line's new quantity. Run it in a transaction (`session`): it reads the
   * line before writing it, and a concurrent change to the line then
   * conflicts and is retried, never lost.
   */
  async mergeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date,
    session: ClientSession,
  ): Promise<number> {
    const filter = this.lineFilter(owner, type, line);
    const existing = await this.items
      .findOne(filter, null, { session })
      .select({ quantity: 1 })
      .lean<Pick<ShoppingCartItem, 'quantity'>>()
      .exec();
    const current = existing?.quantity ?? 0;
    const merged = Math.max(
      current,
      Math.min(current + quantity, maxLineQuantity),
    );
    const expiresAt = this.expiryOf(owner, now);
    await this.items
      .updateOne(
        filter,
        {
          $set: { quantity: merged, expiresAt },
          $setOnInsert: this.newLineFields(owner, line),
        },
        { upsert: true, session },
      )
      .exec();
    await this.renewGuestList(owner, type, expiresAt, session);
    return merged;
  }

  /**
   * Removes the line from the owner's list and returns it, so the caller can
   * move it elsewhere in the same transaction. Null when the list does not
   * have it (any more): another request took it first.
   */
  async takeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
    session?: ClientSession,
  ): Promise<StoredCartLine | null> {
    const item = await this.items
      .findOneAndDelete(
        { _id: lineId, ...this.listFilter(owner, type) },
        { session },
      )
      .lean<CartItemRecord>()
      .exec();
    return item ? toStoredLine(item) : null;
  }

  /** The owner's lines of one product, with any values, oldest first. */
  async findProductLines(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
    session?: ClientSession,
  ): Promise<StoredCartLine[]> {
    const items = await this.items
      .find(
        { ...this.listFilter(owner, type), productId },
        null,
        session ? { session } : undefined,
      )
      .sort({ createdAt: 1, _id: 1 })
      .lean<CartItemRecord[]>()
      .exec();
    return items.map(toStoredLine);
  }

  /** The lines of the owner's list, oldest first. */
  async findByOwner(
    owner: CartOwner,
    type: ShoppingCartType,
  ): Promise<StoredCartLine[]> {
    const items = await this.items
      .find(this.listFilter(owner, type))
      .sort({ createdAt: 1, _id: 1 })
      .lean<CartItemRecord[]>()
      .exec();
    return items.map(toStoredLine);
  }

  /**
   * A page of carts or wishlists, one entry per owner, most recently changed
   * first, each with its `MAX_OWNER_LINES` latest lines. Runs from the
   * `{ shoppingCartType, updatedAt }` index; groups may spill to disk.
   */
  async findOwnerPage(
    query: CartOwnerQuery,
    page: PageRequest,
  ): Promise<Page<CartOwnerList>> {
    const match: Record<string, unknown> = { shoppingCartType: query.type };
    if (query.customerId !== undefined) match.customerId = query.customerId;
    else if (query.ownerType === 'customer') match.customerId = { $ne: null };
    else if (query.ownerType === 'guest') match.customerId = null;

    const having: Record<string, unknown> = {};
    if (query.productId !== undefined) {
      having['lines.productId'] = query.productId;
    }
    if (query.updatedFrom || query.updatedTo) {
      having.updatedAt = {
        ...(query.updatedFrom ? { $gte: query.updatedFrom } : {}),
        ...(query.updatedTo ? { $lte: query.updatedTo } : {}),
      };
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      // Newest line first, so each group starts with it.
      { $sort: { updatedAt: -1, _id: 1 } },
      {
        $group: {
          _id: '$owner',
          customerId: { $first: '$customerId' },
          deviceId: { $first: '$deviceId' },
          updatedAt: { $first: '$updatedAt' },
          lineCount: { $sum: 1 },
          totalQuantity: { $sum: '$quantity' },
          lines: {
            $push: {
              id: '$_id',
              productId: '$productId',
              attributes: '$attributes',
              attributesKey: '$attributesKey',
              quantity: '$quantity',
              createdAt: '$createdAt',
              updatedAt: '$updatedAt',
            },
          },
        },
      },
      ...(Object.keys(having).length > 0 ? [{ $match: having }] : []),
      { $sort: { updatedAt: -1, _id: 1 } },
      {
        $facet: {
          items: [
            { $skip: skipOf(page) },
            { $limit: page.pageSize },
            { $set: { lines: { $slice: ['$lines', MAX_OWNER_LINES] } } },
          ],
          total: [{ $count: 'count' }],
        },
      },
    ];
    const [result] = await this.items
      .aggregate<{ items: OwnerListRecord[]; total: { count: number }[] }>(
        pipeline,
      )
      .allowDiskUse(true)
      .exec();
    return {
      items: (result?.items ?? []).map(({ _id, lines, ...list }) => ({
        ...list,
        owner: _id,
        lines: lines.map(({ id, attributes, ...line }) => ({
          ...line,
          id: id.toHexString(),
          attributes: attributes.map(({ attributeId, valueIds }) => ({
            attributeId,
            valueIds: [...valueIds],
          })),
        })),
      })),
      totalCount: result?.total[0]?.count ?? 0,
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
    const result = await this.items
      .deleteMany({
        customerId: null,
        expiresAt: { $lt: new Date(before.getTime() + GUEST_CART_TTL_MS) },
        ...(type ? { shoppingCartType: type } : {}),
      })
      .exec();
    return result.deletedCount;
  }

  /** The line with this id, if it is in the owner's list. */
  async findLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
    session?: ClientSession,
  ): Promise<StoredCartLine | null> {
    const filter = { _id: lineId, ...this.listFilter(owner, type) };
    const item = await (
      session
        ? this.items.findOne(filter, null, { session })
        : this.items.findOne(filter)
    )
      .lean<CartItemRecord>()
      .exec();
    return item ? toStoredLine(item) : null;
  }

  /**
   * Sets the quantity of a line in the owner's list. Returns false when the
   * owner's list has no such line.
   */
  async setQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
    quantity: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await this.items
      .updateOne(
        { _id: lineId, ...this.listFilter(owner, type) },
        { $set: { quantity } },
      )
      .exec();
    if (result.matchedCount === 0) return false;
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
    const upsert = () =>
      this.items
        .updateOne(
          this.lineFilter(owner, type, line),
          {
            $set: { quantity, expiresAt },
            $setOnInsert: this.newLineFields(owner, line),
          },
          { upsert: true },
        )
        .exec();
    try {
      await upsert();
    } catch (error) {
      // A concurrent request created the line first; set it instead.
      if (!this.isDuplicateKey(error)) throw error;
      await upsert();
    }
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
    await this.items
      .deleteOne(this.lineFilter(owner, type, { productId, attributesKey: '' }))
      .exec();
    await this.renewGuestList(owner, type, this.expiryOf(owner, now));
  }

  /**
   * Removes a line from the owner's list. Returns false when the owner's list
   * has no such line.
   */
  async deleteLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await this.items
      .deleteOne({ _id: lineId, ...this.listFilter(owner, type) })
      .exec();
    if (result.deletedCount === 0) return false;
    await this.renewGuestList(owner, type, this.expiryOf(owner, now));
    return true;
  }

  /** Empties the owner's list and returns how many lines it had. */
  async deleteByOwner(
    owner: CartOwner,
    type: ShoppingCartType,
  ): Promise<number> {
    const result = await this.items
      .deleteMany(this.listFilter(owner, type))
      .exec();
    return result.deletedCount;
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
    session?: ClientSession,
  ): Promise<boolean> {
    if (lines.length === 0) return true;
    const filter = {
      ...this.listFilter(owner, ShoppingCartType.ShoppingCart),
      $or: lines.map((line) => ({ _id: line.id, quantity: line.quantity })),
    };
    const matching = await this.items
      .countDocuments(filter, { session })
      .exec();
    if (matching !== lines.length) return false;
    const result = await this.items.deleteMany(filter, { session }).exec();
    return result.deletedCount === lines.length;
  }

  /** Whether the owner's list has the product, with any values. */
  async hasProduct(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
  ): Promise<boolean> {
    const item = await this.items
      .exists({ ...this.listFilter(owner, type), productId })
      .exec();
    return item !== null;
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
    session?: ClientSession,
  ): Promise<void> {
    if (!expiresAt) return;
    const filter = this.listFilter(owner, type);
    const update = { $set: { expiresAt } };
    await (
      session
        ? this.items.updateMany(filter, update, { session })
        : this.items.updateMany(filter, update)
    ).exec();
  }

  /** Every line of the owner's list. */
  private listFilter(owner: CartOwner, type: ShoppingCartType) {
    return { owner: owner.key, shoppingCartType: type };
  }

  /** The owner's line for this product and values, in the unique index's order. */
  private lineFilter(
    owner: CartOwner,
    type: ShoppingCartType,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ) {
    return {
      ...this.listFilter(owner, type),
      productId: line.productId,
      attributesKey: line.attributesKey,
    };
  }

  /** Fields a line gets only when it is created. */
  private newLineFields(owner: CartOwner, line: CartLineInput) {
    return {
      customerId: owner.customerId,
      deviceId: owner.deviceId,
      attributes: line.attributes,
    };
  }

  private async incrementLine(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    expiresAt: Date | null,
    session?: ClientSession,
  ): Promise<number> {
    // A first attempt can also collide with a concurrent request creating the
    // same line; the retry then finds that line and adds to it. A transaction
    // cannot go on after an error: a concurrent change to the line is a
    // write conflict there, which MongoDB retries as a whole.
    for (let attempt = 1; ; attempt++) {
      try {
        const item = await this.items
          .findOneAndUpdate(
            {
              ...this.lineFilter(owner, type, line),
              quantity: { $lte: maxLineQuantity - quantity },
            },
            {
              $inc: { quantity },
              $set: { expiresAt },
              $setOnInsert: this.newLineFields(owner, line),
            },
            session
              ? { upsert: true, returnDocument: 'after', session }
              : { upsert: true, returnDocument: 'after' },
          )
          .lean<ShoppingCartItem>()
          .exec();
        return item.quantity;
      } catch (error) {
        if (!this.isDuplicateKey(error)) throw error;
        if (session || attempt >= 2) {
          throw new CartLineLimitError(maxLineQuantity);
        }
      }
    }
  }

  /** The number of items in the owner's list: the sum of line quantities. */
  async countProducts(
    owner: CartOwner,
    type: ShoppingCartType,
    session?: ClientSession,
  ): Promise<number> {
    const pipeline = [
      { $match: this.listFilter(owner, type) },
      { $group: { _id: null, total: { $sum: '$quantity' } } },
    ];
    const [result] = await (
      session
        ? this.items.aggregate<{ total: number }>(pipeline, { session })
        : this.items.aggregate<{ total: number }>(pipeline)
    ).exec();
    return result?.total ?? 0;
  }

  private isDuplicateKey(error: unknown): boolean {
    return (
      error instanceof mongo.MongoServerError &&
      error.code === DUPLICATE_KEY_ERROR
    );
  }
}
