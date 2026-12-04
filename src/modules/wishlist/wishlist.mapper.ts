import type { VariantResolution } from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import { toCartItemDto } from '../shopping-cart/cart.mapper.js';
import type { StoredCartLine } from '../shopping-cart/shopping-cart.repository.js';
import type { WishlistDto, WishlistItemDto } from './dto/wishlist.dto.js';
import { wishlistLineWarnings } from './wishlist-warnings.js';

/**
 * A wishlist line priced at today's price, as a cart line, with the
 * wishlist's warnings and whether the variant is in stock.
 */
export function toWishlistItemDto(
  line: StoredCartLine,
  product: Product | null,
  resolution: VariantResolution | null,
): WishlistItemDto {
  return {
    ...toCartItemDto(
      line,
      product,
      resolution,
      wishlistLineWarnings(product, resolution, line.quantity),
    ),
    InStock: resolution?.ok === true && resolution.variant.inStock,
  };
}

/** The whole wishlist from its lines. */
export function toWishlistDto(
  items: WishlistItemDto[],
  totalShoppingCartProducts: number,
): WishlistDto {
  return {
    Items: items,
    TotalWishlistProducts: items.reduce(
      (total, item) => total + item.Quantity,
      0,
    ),
    TotalShoppingCartProducts: totalShoppingCartProducts,
  };
}
