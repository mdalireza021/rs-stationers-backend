import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ _id: false })
export class CartItemAttribute {
  @Prop({ type: Number, required: true })
  attributeId: number;

  @Prop({ type: [Number], default: [] })
  valueIds: number[];
}

/**
 * One cart line: a product with exactly these attribute values. A cart is
 * every line with the same `owner`.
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
   * Set on guest lines only and pushed back on every add; the TTL index then
   * removes abandoned guest carts. Customer lines never expire.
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

// One line per product and selection in each cart; also serves owner lookups.
ShoppingCartItemSchema.index(
  { owner: 1, productId: 1, attributesKey: 1 },
  { unique: true },
);
