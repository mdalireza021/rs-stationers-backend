/**
 * Store-wide settings shared by the landing settings and the product pages.
 * Kept in code until they are stored in MongoDB.
 */

/** The store's only currency: Bangladeshi taka. */
export const STORE_CURRENCY = Object.freeze({
  Id: 6,
  Name: 'Taka',
  Symbol: 'tk',
});

/** Whether customers can use the shopping cart and the wishlist. */
export const STORE_FEATURES = Object.freeze({
  ShoppingCartEnabled: true,
  WishlistEnabled: true,
});

/** Shown on every product page. */
export const STORE_RETURN_POLICY = '7-day easy return';
