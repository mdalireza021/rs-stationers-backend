import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Transaction } from '../../database/transaction-runner.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../catalog/catalog.constants.js';
import { toAttributeSelections } from '../catalog/dto/selected-attribute.dto.js';
import {
  type AttributeSelection,
  ProductVariantResolver,
} from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CartOwner, Shopper } from '../shopping-cart/cart-owner.js';
import type { CartResponseDto } from '../shopping-cart/dto/cart.dto.js';
import {
  alreadyInNote,
  limitProblems,
  PRODUCT_UNAVAILABLE_WARNING,
  selectionProblems,
} from '../shopping-cart/cart-warnings.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
} from '../shopping-cart/shopping-cart.repository.js';
import {
  cannotAddToCart,
  cartItemNotFound,
  ShoppingCartService,
} from '../shopping-cart/shopping-cart.service.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import type {
  AddToWishlistRequestDto,
  AddToWishlistResponseDto,
  WishlistDto,
  WishlistResponseDto,
} from './dto/wishlist.dto.js';
import { toWishlistDto, toWishlistItemDto } from './wishlist.mapper.js';

const CART = ShoppingCartType.ShoppingCart;
const WISHLIST = ShoppingCartType.Wishlist;

export const PRODUCT_ADDED_TO_WISHLIST_MESSAGE =
  'The product has been added to your wishlist';
export const WISHLIST_ITEM_REMOVED_MESSAGE =
  'The product has been removed from your wishlist';
export const WISHLIST_ITEM_MOVED_MESSAGE =
  'The product has been moved to your shopping cart';
export const CART_ITEM_MOVED_TO_WISHLIST_MESSAGE =
  'The product has been moved to your wishlist';
export const WISHLIST_ITEM_NOT_FOUND_MESSAGE = 'Wishlist item not found';
export const WISHLIST_DISABLED_WARNING = 'The wishlist is disabled';
const CANNOT_ADD_MESSAGE = 'The product could not be added to the wishlist';

const cannotAdd = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: CANNOT_ADD_MESSAGE, errors });

const wishlistItemNotFound = (itemId: number): NotFoundException =>
  new NotFoundException({
    message: WISHLIST_ITEM_NOT_FOUND_MESSAGE,
    errors: [`There is no item ${itemId} in your wishlist`],
  });

/**
 * The wishlist, as nopCommerce's: products with their selected values saved
 * to buy later, kept beside the cart for the same owner. Unlike the cart it
 * keeps products that are out of stock; moving a line to the cart runs every
 * check of the cart.
 */
export const VARIANT_NOT_IN_WISHLIST_WARNING =
  'This item cannot be moved to or from the wishlist';

@Injectable()
export class WishlistService {
  constructor(
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly lists: ShoppingCartRepository,
    private readonly shoppingCart: ShoppingCartService,
    private readonly transactions: TransactionRunner,
    private readonly settings: SettingsService,
  ) {}

  /**
   * The shopper's wishlist, priced and checked against today's products.
   */
  async getWishlist(shopper: Shopper): Promise<WishlistResponseDto> {
    return this.respond(
      await this.buildWishlist(shopper),
      DEFAULT_SUCCESS_MESSAGE,
    );
  }

  /**
   * Adds a product with its selected values to the owner's wishlist. Adding
   * the same product and values again raises that line's quantity.
   * @throws NotFoundException when the product does not exist or is hidden.
   * @throws BadRequestException when the wishlist is off, the selection is
   *   invalid or incomplete, the variant is not sold, or the quantity breaks
   *   the product's limits. Stock is not checked.
   */
  async addToWishlist(
    owner: CartOwner,
    request: AddToWishlistRequestDto,
    now: Date = new Date(),
  ): Promise<AddToWishlistResponseDto> {
    const { ProductId, Quantity, Attributes } = request.Data;

    await this.assertWishlistEnabled();
    const product = await this.products.findPublished(ProductId);
    if (!product) {
      throw new NotFoundException({
        message: PRODUCT_NOT_FOUND_MESSAGE,
        errors: [`There is no product with id ${ProductId}`],
      });
    }

    const lineQuantity = await this.addProduct(
      owner,
      product,
      Quantity,
      toAttributeSelections(Attributes),
      now,
    );

    return {
      Data: {
        ProductId: product.productId,
        Quantity: lineQuantity,
        TotalWishlistProducts: await this.lists.countProducts(owner, WISHLIST),
      },
      Message: PRODUCT_ADDED_TO_WISHLIST_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Removes a line from the owner's wishlist and returns the wishlist.
   * @throws NotFoundException when the owner's wishlist has no such line.
   */
  async removeItem(
    shopper: Shopper,
    itemId: number,
    now: Date = new Date(),
  ): Promise<WishlistResponseDto> {
    if (!(await this.lists.deleteLine(shopper.owner, WISHLIST, itemId, now))) {
      throw wishlistItemNotFound(itemId);
    }
    return this.respond(
      await this.buildWishlist(shopper),
      WISHLIST_ITEM_REMOVED_MESSAGE,
    );
  }

  /**
   * Adds a wishlist line to the owner's cart, with its quantity and values,
   * and removes it from the wishlist, in one transaction: requests that race
   * to move the same line add it once, and the others get 404. Returns the
   * wishlist.
   * @throws NotFoundException when the owner's wishlist has no such line (or
   *   no longer: a concurrent request moved or removed it).
   * @throws BadRequestException when the cart refuses the line (as adding to
   *   the cart does: not sold, options changed, limits, stock); the line then
   *   stays in the wishlist.
   */
  async moveToCart(
    shopper: Shopper,
    itemId: number,
    now: Date = new Date(),
  ): Promise<WishlistResponseDto> {
    const { owner } = shopper;
    // Everything read outside the transaction is read before it: a read made
    // inside it on another connection could starve the pool when many requests
    // race, each holding a connection and waiting for a second.
    const preview = await this.lists.findLine(owner, WISHLIST, itemId);
    if (!preview) throw wishlistItemNotFound(itemId);
    if (preview.variantRowId) {
      throw cannotAddToCart(VARIANT_NOT_IN_WISHLIST_WARNING);
    }
    const product = await this.products.findPublished(preview.productId);
    if (!product) throw cannotAddToCart(PRODUCT_UNAVAILABLE_WARNING);
    await this.shoppingCart.assertCartEnabled();
    await this.transactions.run(async (session) => {
      const line = await this.lists.findLine(owner, WISHLIST, itemId, session);
      if (!line || line.productId !== product.productId) {
        throw wishlistItemNotFound(itemId);
      }
      await this.shoppingCart.addProduct(
        owner,
        product,
        line.quantity,
        line.attributes,
        now,
        session,
      );
      // Taken by a concurrent request since it was read: throwing rolls the
      // cart back, so the line is added once.
      if (!(await this.lists.takeLine(owner, WISHLIST, line.id, session))) {
        throw wishlistItemNotFound(itemId);
      }
    });

    return this.respond(
      await this.buildWishlist(shopper),
      WISHLIST_ITEM_MOVED_MESSAGE,
    );
  }

  /**
   * Adds a cart line to the owner's wishlist, with its quantity and values,
   * and removes it from the cart, in one transaction: requests that race to
   * move the same line add it once, and the others get 404. Returns the cart.
   * @throws NotFoundException when the owner's cart has no such line (or no
   *   longer: a concurrent request moved or removed it).
   * @throws BadRequestException when the wishlist refuses the line (as adding
   *   to the wishlist does: off, not sold, options changed, maximum); the
   *   line then stays in the cart.
   */
  async moveFromCart(
    shopper: Shopper,
    itemId: number,
    now: Date = new Date(),
  ): Promise<CartResponseDto> {
    const { owner } = shopper;
    await this.assertWishlistEnabled();
    // Read before the transaction, as in `moveToCart`.
    const preview = await this.lists.findLine(owner, CART, itemId);
    if (!preview) throw cartItemNotFound(itemId);
    // A variant line has no product of the old catalog to keep in a wishlist.
    if (preview.variantRowId) throw cannotAdd(VARIANT_NOT_IN_WISHLIST_WARNING);
    const product = await this.products.findPublished(preview.productId);
    if (!product) throw cannotAdd(PRODUCT_UNAVAILABLE_WARNING);
    await this.transactions.run(async (session) => {
      const line = await this.lists.findLine(owner, CART, itemId, session);
      if (!line || line.productId !== product.productId) {
        throw cartItemNotFound(itemId);
      }
      await this.addProduct(
        owner,
        product,
        line.quantity,
        line.attributes,
        now,
        session,
      );
      // Taken by a concurrent request since it was read: throwing rolls the
      // wishlist back, so the line is added once.
      if (!(await this.lists.takeLine(owner, CART, line.id, session))) {
        throw cartItemNotFound(itemId);
      }
    });

    const cart = await this.shoppingCart.getCart(shopper);
    return { ...cart, Message: CART_ITEM_MOVED_TO_WISHLIST_MESSAGE };
  }

  /**
   * Adds `quantity` of a published product with these values to the owner's
   * wishlist, with every check of adding to it, and returns the line's new
   * quantity. With `session` the list's reads and writes are part of that
   * transaction.
   * @throws BadRequestException when the selection is invalid or incomplete,
   *   the variant is not sold, or the quantity breaks the product's limits.
   */
  private async addProduct(
    owner: CartOwner,
    product: Product,
    quantity: number,
    selections: readonly AttributeSelection[],
    now: Date,
    session?: Transaction,
  ): Promise<number> {
    const resolution = this.variants.resolve(product, selections);
    if (!resolution.ok) throw cannotAdd(...resolution.errors);
    const variant = resolution.variant;
    const selection = selectionProblems(product, variant);
    if (selection.length > 0) throw cannotAdd(...selection);

    const line = {
      productId: product.productId,
      attributes: variant.selections,
      attributesKey: variant.selectionKey,
    };
    const inWishlist = await this.lists.findLineQuantity(
      owner,
      WISHLIST,
      line,
      session,
    );
    const [problem] = limitProblems(
      product,
      inWishlist + quantity,
      alreadyInNote(inWishlist, 'wishlist'),
    );
    if (problem) throw cannotAdd(problem);

    try {
      return await this.lists.addQuantity(
        owner,
        WISHLIST,
        line,
        quantity,
        product.orderMaximumQuantity,
        now,
        session,
      );
    } catch (error) {
      if (error instanceof CartLineLimitError) {
        throw cannotAdd(
          `You can buy at most ${error.maxQuantity} of this product`,
        );
      }
      throw error;
    }
  }

  private async assertWishlistEnabled(): Promise<void> {
    if (!(await this.settings.getStorefrontSettings()).wishlistEnabled) {
      throw cannotAdd(WISHLIST_DISABLED_WARNING);
    }
  }

  /**
   * Every line priced and checked against the product as it is now. Lines
   * are never dropped silently: one that can no longer be bought stays, with
   * warnings, until the customer removes it.
   */
  private async buildWishlist(shopper: Shopper): Promise<WishlistDto> {
    const { owner } = shopper;
    const [lines, totalShoppingCartProducts] = await Promise.all([
      this.lists.findByOwner(owner, WISHLIST),
      this.lists.countProducts(owner, CART),
    ]);
    const products = new Map(
      (
        await this.products.findPublishedByIds(
          lines.map((line) => line.productId),
        )
      ).map((product) => [product.productId, product]),
    );

    const items = lines.map((line) => {
      const product = products.get(line.productId) ?? null;
      const resolution = product
        ? this.variants.resolve(product, line.attributes)
        : null;
      return toWishlistItemDto(line, product, resolution);
    });
    return toWishlistDto(items, totalShoppingCartProducts);
  }

  private respond(wishlist: WishlistDto, message: string): WishlistResponseDto {
    return { Data: wishlist, Message: message, ErrorList: [''] };
  }
}
