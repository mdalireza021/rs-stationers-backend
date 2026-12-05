import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * What a cart owner chose for checkout besides the lines: for now the coupon
 * codes they applied. A guest's expires with their cart; a customer's
 * follows the account.
 */
@Schema({ collection: 'cart_states', timestamps: true })
export class CartState {
  /** `customer:<customerId>` or `guest:<deviceId>`, as the cart's owner. */
  @Prop({ type: String, required: true, unique: true })
  ownerKey: string;

  @Prop({ type: Number, default: null })
  customerId: number | null;

  @Prop({ type: String, default: null })
  deviceId: string | null;

  /** Upper case, in the order applied. */
  @Prop({ type: [String], default: [] })
  couponCodes: string[];

  /** Guests only: the TTL index removes it then. */
  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type CartStateDocument = HydratedDocument<CartState>;
export const CartStateSchema = SchemaFactory.createForClass(CartState);

CartStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
