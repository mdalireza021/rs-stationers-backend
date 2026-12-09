import type { cartStates } from '../../../database/schema/cart.js';

/** The coupon codes a cart owner applied (a row of `cart_states`). */
export type CartState = typeof cartStates.$inferSelect;
