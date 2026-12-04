import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, mongo, type Types } from 'mongoose';
import type { AttributeSelection } from '../catalog/product-variant.resolver.js';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartItem } from './schemas/shopping-cart-item.schema.js';

const DUPLICATE_KEY_ERROR = 11000;

/** How long an untouched guest cart is kept. */
export const GUEST_CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** What to add: a product with a resolved attribute selection. */
export interface CartLineInput {
  productId: number;
  attributes: AttributeSelection[];
  attributesKey: string;
}

/** A line in a cart, as stored. `id` is its MongoDB `_id` as hex. */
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

/** Adding would take the line above the quantity allowed for one line. */
export class CartLineLimitError extends Error {
  constructor(readonly maxQuantity: number) {
    super(`A cart line may hold at most ${maxQuantity}`);
  }
}

/** MongoDB access for cart lines. Returns plain objects, not documents. */
@Injectable()
export class ShoppingCartRepository {
  constructor(
    @InjectModel(ShoppingCartItem.name)
    private readonly items: Model<ShoppingCartItem>,
  ) {}

  /** The quantity of this line in the owner's cart; 0 when there is none. */
  async findLineQuantity(
    owner: CartOwner,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ): Promise<number> {
    const item = await this.items
      .findOne({
        owner: owner.key,
        productId: line.productId,
        attributesKey: line.attributesKey,
      })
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
   * cart then expires GUEST_CART_TTL_MS after this change.
   * @throws CartLineLimitError when the line would exceed `maxLineQuantity`.
   */
  async addQuantity(
    owner: CartOwner,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date = new Date(),
  ): Promise<number> {
    if (quantity > maxLineQuantity) {
      throw new CartLineLimitError(maxLineQuantity);
    }

    const expiresAt = this.expiryOf(owner, now);
    const lineQuantity = await this.incrementLine(
      owner,
      line,
      quantity,
      maxLineQuantity,
      expiresAt,
    );
    await this.renewGuestCart(owner, expiresAt);
    return lineQuantity;
  }

  /**
   * Moves a line into the owner's cart, as when a guest signs in: adds
   * `quantity` to the owner's line for the same product and values, or
   * creates it. Never exceeds `maxLineQuantity`: a line that would go over is
   * filled up to it instead. Returns the line's new quantity.
   */
  async mergeLine(
    owner: CartOwner,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    now: Date = new Date(),
  ): Promise<number> {
    try {
      return await this.addQuantity(
        owner,
        line,
        Math.min(quantity, maxLineQuantity),
        maxLineQuantity,
        now,
      );
    } catch (error) {
      if (!(error instanceof CartLineLimitError)) throw error;
    }

    // `$max` fills the line up to the maximum, and never lowers a line that
    // is already above it (after the product's maximum was lowered).
    const expiresAt = this.expiryOf(owner, now);
    const item = await this.items
      .findOneAndUpdate(
        {
          owner: owner.key,
          productId: line.productId,
          attributesKey: line.attributesKey,
        },
        {
          $max: { quantity: maxLineQuantity },
          $set: { expiresAt },
          $setOnInsert: this.newLineFields(owner, line),
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean<ShoppingCartItem>()
      .exec();
    await this.renewGuestCart(owner, expiresAt);
    return item.quantity;
  }

  /** The owner's cart lines, oldest first. */
  async findByOwner(owner: CartOwner): Promise<StoredCartLine[]> {
    const items = await this.items
      .find({ owner: owner.key })
      .sort({ createdAt: 1, _id: 1 })
      .lean<CartItemRecord[]>()
      .exec();
    return items.map(toStoredLine);
  }

  /** The line with this id, if it is in the owner's cart. */
  async findLine(
    owner: CartOwner,
    lineId: string,
  ): Promise<StoredCartLine | null> {
    const item = await this.items
      .findOne({ _id: lineId, owner: owner.key })
      .lean<CartItemRecord>()
      .exec();
    return item ? toStoredLine(item) : null;
  }

  /**
   * Sets the quantity of a line in the owner's cart. Returns false when the
   * owner's cart has no such line.
   */
  async setQuantity(
    owner: CartOwner,
    lineId: string,
    quantity: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await this.items
      .updateOne({ _id: lineId, owner: owner.key }, { $set: { quantity } })
      .exec();
    if (result.matchedCount === 0) return false;
    await this.renewGuestCart(owner, this.expiryOf(owner, now));
    return true;
  }

  /**
   * Removes a line from the owner's cart. Returns false when the owner's cart
   * has no such line.
   */
  async deleteLine(
    owner: CartOwner,
    lineId: string,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await this.items
      .deleteOne({ _id: lineId, owner: owner.key })
      .exec();
    if (result.deletedCount === 0) return false;
    await this.renewGuestCart(owner, this.expiryOf(owner, now));
    return true;
  }

  /** Empties the owner's cart and returns how many lines it had. */
  async deleteByOwner(owner: CartOwner): Promise<number> {
    const result = await this.items.deleteMany({ owner: owner.key }).exec();
    return result.deletedCount;
  }

  /** When a guest's cart expires after a change now; customer carts never do. */
  private expiryOf(owner: CartOwner, now: Date): Date | null {
    return owner.customerId === null
      ? new Date(now.getTime() + GUEST_CART_TTL_MS)
      : null;
  }

  /**
   * Renews every line of a guest's cart, so it expires as a whole and not
   * one line at a time. Nothing to do for a customer's cart.
   */
  private async renewGuestCart(
    owner: CartOwner,
    expiresAt: Date | null,
  ): Promise<void> {
    if (!expiresAt) return;
    await this.items
      .updateMany({ owner: owner.key }, { $set: { expiresAt } })
      .exec();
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
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
    expiresAt: Date | null,
  ): Promise<number> {
    // A first attempt can also collide with a concurrent request creating the
    // same line; the retry then finds that line and adds to it.
    for (let attempt = 1; ; attempt++) {
      try {
        const item = await this.items
          .findOneAndUpdate(
            {
              owner: owner.key,
              productId: line.productId,
              attributesKey: line.attributesKey,
              quantity: { $lte: maxLineQuantity - quantity },
            },
            {
              $inc: { quantity },
              $set: { expiresAt },
              $setOnInsert: this.newLineFields(owner, line),
            },
            { upsert: true, returnDocument: 'after' },
          )
          .lean<ShoppingCartItem>()
          .exec();
        return item.quantity;
      } catch (error) {
        if (!this.isDuplicateKey(error)) throw error;
        if (attempt >= 2) throw new CartLineLimitError(maxLineQuantity);
      }
    }
  }

  /** The number of items in the owner's cart: the sum of line quantities. */
  async countProducts(owner: CartOwner): Promise<number> {
    const [result] = await this.items
      .aggregate<{ total: number }>([
        { $match: { owner: owner.key } },
        { $group: { _id: null, total: { $sum: '$quantity' } } },
      ])
      .exec();
    return result?.total ?? 0;
  }

  private isDuplicateKey(error: unknown): boolean {
    return (
      error instanceof mongo.MongoServerError &&
      error.code === DUPLICATE_KEY_ERROR
    );
  }
}
