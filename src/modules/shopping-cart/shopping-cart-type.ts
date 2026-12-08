/**
 * Which list a line belongs to, as nopCommerce's `ShoppingCartType`. Each
 * owner has one shopping cart and one wishlist, stored together.
 */
export enum ShoppingCartType {
  ShoppingCart = 'ShoppingCart',
  Wishlist = 'Wishlist',
}
