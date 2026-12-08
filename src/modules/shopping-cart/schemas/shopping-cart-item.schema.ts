import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { ShoppingCartType } from '../shopping-cart-type.js';

@Schema({ _id: false })
export class CartItemAttribute {
  @Prop({ type: Number, required: true })
  attributeId: number;

  @Prop({ type: [Number], default: [] })
  valueIds: number[];
}

/**
 * One line of a shopping cart or wishlist: a product with exactly these
 * attribute values. A cart is every line with the same `owner` and
 * `shoppingCartType`.
 *
 * `autoIndex` is on even in production: the unique line index is what keeps
 * a line within its maximum quantity and stops duplicate lines, so the cart
 * must never run without it. Creating an index that exists is a no-op.
 */
@Schema({
  collection: 'shopping_cart_items',
  timestamps: true,
  autoIndex: true,
})
export class ShoppingCartItem {
  /** `customer:<customerId>` or `guest:<deviceId>`. */
  @Prop({ type: String, required: true })
  owner: string;

  /**
   * The cart or the wishlist. Lines saved before wishlists existed have no
   * value until `npm run db:indexes` sets it to `ShoppingCart`.
   */
  @Prop({
    type: String,
    enum: Object.values(ShoppingCartType),
    required: true,
    default: ShoppingCartType.ShoppingCart,
  })
  shoppingCartType: ShoppingCartType;

  @Prop({ type: Number, default: null })
  customerId: number | null;

  @Prop({ type: String, default: null })
  deviceId: string | null;

  @Prop({ type: Number, required: true })
  productId: number;

  @Prop({
    type: [SchemaFactory.createForClass(CartItemAttribute)],
    default: [],
  })
  attributes: CartItemAttribute[];

  /** The selected values as a stable key, e.g. `1:12|2:21`; '' for none. */
  @Prop({ type: String, default: '' })
  attributesKey: string;

  @Prop({ type: Number, required: true, min: 1 })
  quantity: number;

  /**
   * Set on guest lines only and pushed back on every change to their list;
   * the TTL index then removes abandoned guest carts and wishlists. Customer
   * lines never expire.
   */
  @Prop({ type: Date, default: null, expires: 0 })
  expiresAt: Date | null;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type ShoppingCartItemDocument = HydratedDocument<ShoppingCartItem>;
export const ShoppingCartItemSchema =
  SchemaFactory.createForClass(ShoppingCartItem);

// One line per product and selection in each cart and wishlist; also serves
// the lookups of a whole list.
ShoppingCartItemSchema.index(
  { owner: 1, shoppingCartType: 1, productId: 1, attributesKey: 1 },
  { unique: true },
);

// The admin list of carts: each list type, most recently changed first.
ShoppingCartItemSchema.index({ shoppingCartType: 1, updatedAt: -1 });

/**
 * The line index from before wishlists: one line per product and selection
 * per owner, which would stop a product being in both lists. `npm run
 * db:indexes` drops it.
 */
export const LEGACY_CART_LINE_INDEX = 'owner_1_productId_1_attributesKey_1';
