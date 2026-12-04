import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, mongo } from 'mongoose';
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

    const expiresAt =
      owner.customerId === null
        ? new Date(now.getTime() + GUEST_CART_TTL_MS)
        : null;
    const lineQuantity = await this.incrementLine(
      owner,
      line,
      quantity,
      maxLineQuantity,
      expiresAt,
    );

    if (expiresAt) {
      // Renew every line, so the guest cart expires as a whole and not one
      // line at a time.
      await this.items
        .updateMany({ owner: owner.key }, { $set: { expiresAt } })
        .exec();
    }
    return lineQuantity;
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
              $setOnInsert: {
                customerId: owner.customerId,
                deviceId: owner.deviceId,
                attributes: line.attributes,
              },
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
