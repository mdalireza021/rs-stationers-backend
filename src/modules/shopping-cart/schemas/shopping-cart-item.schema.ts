import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { shoppingCartItems } from '../../../database/schema/cart.js';

/** One line of a cart or wishlist (a row of `shopping_cart_items`). */
export type ShoppingCartItem = WithOptionalTimestamps<
  typeof shoppingCartItems.$inferSelect
>;
