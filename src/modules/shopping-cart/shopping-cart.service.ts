import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  type CatalogLine,
  catalogLineProblems,
} from '../catalog-lines/catalog-line.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../catalog/catalog.constants.js';
import { toAttributeSelections } from '../catalog/dto/selected-attribute.dto.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { AttributeSelection } from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import { DiscountService } from '../discount/discount.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CartOwner, Shopper } from './cart-owner.js';
import {
  alreadyInNote,
  buyButtonDisabledWarning,
  type CartQuantities,
  cartLineWarnings,
  heldOf,
  otherLines,
  quantityProblems,
  selectionProblems,
  stockedLine,
} from './cart-warnings.js';
import {
  CART_DISABLED_WARNING,
  type CartDiscounts,
  toCartDto,
  toCartItemDto,
  toVariantCartItemDto,
} from './cart.mapper.js';
import type {
  CartDto,
  CartItemDto,
  CartResponseDto,
  UpdateCartItemRequestDto,
} from './dto/cart.dto.js';
import type {
  AddToCartRequestDto,
  AddToCartResponseDto,
  AddToCartResultDto,
} from './dto/add-to-cart.dto.js';
import type {
  CartProductDto,
  CartProductsResponseDto,
  SetProductQuantityResponseDto,
} from './dto/cart-product.dto.js';
import type { ApplyCouponRequestDto } from './dto/coupon.dto.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
  type StoredCartLine,
} from './shopping-cart.repository.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const CART = ShoppingCartType.ShoppingCart;

/** A cart line priced against its product as it is now. */
interface PricedLine {
  item: CartItemDto;
}

/** The priced lines with the discounts that priced them. */
interface PricedCart {
  lines: PricedLine[];
  /** The published products of the lines. */
  products: Product[];
  /** The variants of the variant lines. */
  variants: CatalogLine[];
  discounts: CartDiscounts;
}

export const PRODUCT_ADDED_TO_CART_MESSAGE =
  'The product has been added to your shopping cart';
export const SELECT_ATTRIBUTES_MESSAGE = 'Please choose the product options';
export const CART_UPDATED_MESSAGE = 'The shopping cart has been updated';
export const CART_ITEM_REMOVED_MESSAGE =
  'The product has been removed from your shopping cart';
export const VARIANT_NOT_FOUND_MESSAGE = 'Variant not found';
export const CART_CLEARED_MESSAGE = 'Your shopping cart is empty';
export const CART_ITEM_NOT_FOUND_MESSAGE = 'Cart item not found';
export const CANNOT_ADD_TO_CART_MESSAGE =
  'The product could not be added to the cart';
export const COUPON_APPLIED_MESSAGE = 'The coupon code has been applied';
export const COUPON_REMOVED_MESSAGE = 'The coupon code has been removed';
const CANNOT_UPDATE_MESSAGE = 'The cart item could not be updated';

/** Throws 400 in the mobile envelope with these field-level errors. */
export const cannotAddToCart = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: CANNOT_ADD_TO_CART_MESSAGE, errors });

export const cartItemNotFound = (itemId: number): NotFoundException =>
  new NotFoundException({
    message: CART_ITEM_NOT_FOUND_MESSAGE,
    errors: [`There is no item ${itemId} in your cart`],
  });

@Injectable()
export class ShoppingCartService {
  constructor(
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly cart: ShoppingCartRepository,
    private readonly settings: SettingsService,
    private readonly discounts: DiscountService,
    private readonly catalog: CatalogLineRepository,
  ) {}

  /** The shopper's cart, priced with their discounts against today's products. */
  async getCart(shopper: Shopper): Promise<CartResponseDto> {
    return this.respond(await this.buildCart(shopper), '');
  }

  /**
   * Applies a coupon code to the shopper's cart and returns the cart.
   * @throws BadRequestException when no discount has the code, the shopper
   *   cannot use it now, or the cart has the most codes it may have.
   */
  async applyCoupon(
    shopper: Shopper,
    request: ApplyCouponRequestDto,
  ): Promise<CartResponseDto> {
    await this.discounts.applyCoupon(shopper, request.Data.CouponCode);
    return this.respond(await this.buildCart(shopper), COUPON_APPLIED_MESSAGE);
  }

  /**
   * Removes a coupon code from the shopper's cart and returns the cart.
   * @throws NotFoundException when the cart does not have it applied.
   */
  async removeCoupon(
    shopper: Shopper,
    couponCode: string,
  ): Promise<CartResponseDto> {
    await this.discounts.removeCoupon(shopper.owner, couponCode);
    return this.respond(await this.buildCart(shopper), COUPON_REMOVED_MESSAGE);
  }

  /**
   * Sets the quantity of a line in the owner's cart and returns the cart.
   * The line must still be buyable in that quantity, counted with the cart's
   * other lines of the product for its limits and its stock.
   * @throws NotFoundException when the owner's cart has no such line.
   * @throws BadRequestException when the cart is off, the product is no
   *   longer sold or its options changed, or the quantity breaks the
   *   product's limits or its stock.
   */
  async updateItem(
    shopper: Shopper,
    itemId: number,
    request: UpdateCartItemRequestDto,
    now: Date = new Date(),
  ): Promise<CartResponseDto> {
    const { owner } = shopper;
    const { Quantity } = request.Data;
    if (!(await this.settings.getStorefrontSettings()).shoppingCartEnabled) {
      throw this.cannotUpdate(CART_DISABLED_WARNING);
    }

    const line = await this.cart.findLine(owner, CART, itemId);
    if (!line) throw cartItemNotFound(itemId);

    const problems = line.variantRowId
      ? catalogLineProblems(
          (await this.catalog.byRowIds([line.variantRowId]))[0],
          Quantity,
        )
      : await this.productLineProblems(owner, line, Quantity);
    if (problems.length > 0) throw this.cannotUpdate(...problems);

    // Removed by a concurrent request since it was read.
    if (!(await this.cart.setQuantity(owner, CART, itemId, Quantity, now))) {
      throw cartItemNotFound(itemId);
    }
    return this.respond(await this.buildCart(shopper), CART_UPDATED_MESSAGE);
  }

  /** Why an old-catalog line cannot have this quantity. */
  private async productLineProblems(
    owner: CartOwner,
    line: StoredCartLine,
    quantity: number,
  ): Promise<string[]> {
    const product = await this.products.findPublished(line.productId);
    const resolution = product
      ? this.variants.resolve(product, line.attributes)
      : null;
    const besides =
      product && resolution?.ok
        ? await this.heldInCart(
            owner,
            product,
            resolution.variant.stockKey,
            line.id,
          )
        : undefined;
    return cartLineWarnings(product, resolution, quantity, besides);
  }

  /**
   * Removes a line from the owner's cart and returns the cart.
   * @throws NotFoundException when the owner's cart has no such line.
   */
  async removeItem(
    shopper: Shopper,
    itemId: number,
    now: Date = new Date(),
  ): Promise<CartResponseDto> {
    if (!(await this.cart.deleteLine(shopper.owner, CART, itemId, now))) {
      throw cartItemNotFound(itemId);
    }
    return this.respond(
      await this.buildCart(shopper),
      CART_ITEM_REMOVED_MESSAGE,
    );
  }

  /**
   * Empties the shopper's cart. Succeeds when it is already empty. Coupon
   * codes stay applied.
   */
  async clearCart(shopper: Shopper): Promise<CartResponseDto> {
    await this.cart.deleteByOwner(shopper.owner, CART);
    return this.respond(await this.buildCart(shopper), CART_CLEARED_MESSAGE);
  }

  /** The products in the owner's cart, for the quantity controls of cards. */
  async getProductQuantities(
    owner: CartOwner,
  ): Promise<CartProductsResponseDto> {
    const lines = await this.cart.findByOwner(owner, CART);
    // Variant lines have no product card of the old catalog.
    const productLines = lines.filter((line) => !line.variantRowId);
    const products = await this.products.findPublishedByIds(
      productLines.map((line) => line.productId),
    );
    const byId = new Map(products.map((p) => [p.productId, p]));

    const items = new Map<number, CartProductDto>();
    for (const line of productLines) {
      const held = items.get(line.productId);
      const redirect = this.needsDetailsPage(byId.get(line.productId) ?? null, [
        line,
      ]);
      items.set(line.productId, {
        ProductId: line.productId,
        Quantity: (held?.Quantity ?? 0) + line.quantity,
        RedirectToProductDetails:
          redirect || (held?.RedirectToProductDetails ?? false),
      });
    }

    return {
      Data: {
        Items: [...items.values()],
        TotalShoppingCartProducts: lines.reduce(
          (total, line) => total + line.quantity,
          0,
        ),
      },
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Sets how many of a product without attributes the owner's cart holds;
   * 0 removes it. For a product with attributes nothing changes and the
   * result says to open the product details page.
   * @throws NotFoundException when adding a product that does not exist or
   *   is hidden. Removing one always succeeds.
   * @throws BadRequestException when the cart or the product's buy button is
   *   off, or the quantity breaks the product's limits or its stock.
   */
  async setProductQuantity(
    owner: CartOwner,
    productId: number,
    quantity: number,
    now: Date = new Date(),
  ): Promise<SetProductQuantityResponseDto> {
    const [product, lines] = await Promise.all([
      this.products.findPublished(productId),
      this.cart.findProductLines(owner, CART, productId),
    ]);

    if (product && this.needsDetailsPage(product, lines)) {
      return this.productResult(owner, productId, {
        redirect: true,
        message: SELECT_ATTRIBUTES_MESSAGE,
      });
    }

    if (quantity === 0) {
      await this.cart.deleteProductLine(owner, CART, productId, now);
      return this.productResult(owner, productId, {
        message: CART_ITEM_REMOVED_MESSAGE,
      });
    }

    if (!product) throw this.productNotFound(productId);
    await this.assertCartEnabled();
    const resolution = this.variants.resolve(product, []);
    const [problem] = cartLineWarnings(product, resolution, quantity);
    if (problem) throw this.cannotUpdate(problem);

    await this.cart.setProductQuantity(owner, CART, productId, quantity, now);
    return this.productResult(owner, productId, {
      message: CART_UPDATED_MESSAGE,
    });
  }

  /**
   * Adds a product with its selected attribute values to the owner's cart.
   * Adding the same product and values again raises that line's quantity.
   * @throws NotFoundException when the product does not exist or is hidden.
   * @throws BadRequestException as `addProduct`.
   */
  async addToCart(
    owner: CartOwner,
    request: AddToCartRequestDto,
    now: Date = new Date(),
  ): Promise<AddToCartResponseDto> {
    const { ProductId, VariantId, Quantity, Attributes } = request.Data;
    if (
      VariantId !== undefined &&
      (ProductId !== undefined || (Attributes?.length ?? 0) > 0)
    ) {
      throw cannotAddToCart(
        'Send Data.VariantId without Data.ProductId and Data.Attributes',
      );
    }

    await this.assertCartEnabled();
    if (VariantId !== undefined) {
      return {
        Data: await this.addVariant(owner, VariantId, Quantity, now),
        Message: PRODUCT_ADDED_TO_CART_MESSAGE,
        ErrorList: [''],
      };
    }
    // The form requires it without a VariantId.
    if (ProductId === undefined) throw cannotAddToCart('ProductId is required');
    const product = await this.products.findPublished(ProductId);
    if (!product) throw this.productNotFound(ProductId);

    return {
      Data: await this.addProduct(
        owner,
        product,
        Quantity,
        toAttributeSelections(Attributes),
        now,
      ),
      Message: PRODUCT_ADDED_TO_CART_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Adds `quantity` of a published product with these values to the owner's
   * cart, with every check of adding to the cart, and returns the line's new
   * quantity. The product's limits and stock count what the cart already
   * holds of it, in every line. Also the way in from elsewhere, such as the
   * wishlist; with `session` its reads and writes are part of that
   * transaction.
   * @throws BadRequestException when the cart or the product's buy button is
   *   off, the selection is invalid or incomplete, the variant is not sold,
   *   or the quantity breaks the product's limits or its stock.
   */
  async addProduct(
    owner: CartOwner,
    product: Product,
    quantity: number,
    selections: readonly AttributeSelection[],
    now: Date = new Date(),
    session?: Transaction,
  ): Promise<AddToCartResultDto> {
    // Inside a transaction the caller has checked already: a settings read
    // here would take a second pool connection while the transaction holds one.
    if (!session) await this.assertCartEnabled();
    if (product.disableBuyButton) {
      throw cannotAddToCart(buyButtonDisabledWarning(product));
    }

    const resolution = this.variants.resolve(product, selections);
    if (!resolution.ok) throw cannotAddToCart(...resolution.errors);
    const variant = resolution.variant;
    const selection = selectionProblems(product, variant);
    if (selection.length > 0) throw cannotAddToCart(...selection);

    const line = {
      productId: product.productId,
      attributes: variant.selections,
      attributesKey: variant.selectionKey,
    };
    const inCart = await this.heldInCart(
      owner,
      product,
      variant.stockKey,
      undefined,
      session,
    );
    // The cart after adding must respect the limits and the stock; the first
    // problem is the one to fix.
    const [problem] = quantityProblems(
      product,
      variant,
      quantity,
      inCart,
      alreadyInNote,
    );
    if (problem) throw cannotAddToCart(problem);

    let lineQuantity: number;
    try {
      lineQuantity = await this.cart.addQuantity(
        owner,
        CART,
        line,
        quantity,
        product.orderMaximumQuantity,
        now,
        session,
      );
    } catch (error) {
      if (error instanceof CartLineLimitError) {
        throw cannotAddToCart(
          `You can buy at most ${error.maxQuantity} of this product`,
        );
      }
      throw error;
    }

    return {
      ProductId: product.productId,
      Quantity: lineQuantity,
      TotalShoppingCartProducts: await this.cart.countProducts(
        owner,
        CART,
        session,
      ),
    };
  }

  /**
   * Adds `quantity` of a new-catalog variant to the owner's cart, checking
   * that it is on sale and that the cart's total of it respects its limits
   * and stock. Nothing is held until checkout. With `session` its writes are
   * part of that transaction.
   * @throws NotFoundException when there is no such variant on sale.
   * @throws BadRequestException for the first limit or stock problem.
   */
  async addVariant(
    owner: CartOwner,
    variantId: number,
    quantity: number,
    now: Date = new Date(),
    session?: Transaction,
  ): Promise<AddToCartResultDto> {
    const [variant] = await this.catalog.byCodes([variantId], session);
    if (!variant?.onSale) {
      throw new NotFoundException({
        message: VARIANT_NOT_FOUND_MESSAGE,
        errors: [`There is no variant with id ${variantId} on sale`],
      });
    }
    const line = {
      productId: 0,
      variantRowId: variant.variantRowId,
      attributes: [],
      attributesKey: '',
    };
    const inCart = await this.cart.findLineQuantity(owner, CART, line, session);
    const [problem] = catalogLineProblems(variant, quantity, inCart);
    if (problem) throw cannotAddToCart(problem);

    let lineQuantity: number;
    try {
      lineQuantity = await this.cart.addQuantity(
        owner,
        CART,
        line,
        quantity,
        variant.maxQuantity,
        now,
        session,
      );
    } catch (error) {
      if (error instanceof CartLineLimitError) {
        throw cannotAddToCart(
          `You can buy at most ${error.maxQuantity} of this product`,
        );
      }
      throw error;
    }
    return {
      ProductId: 0,
      VariantId: variant.variantId,
      Quantity: lineQuantity,
      TotalShoppingCartProducts: await this.cart.countProducts(
        owner,
        CART,
        session,
      ),
    };
  }

  /**
   * Whether the product's quantity cannot be set from a card: it has
   * attributes to choose, or the cart holds it with chosen options.
   */
  private needsDetailsPage(
    product: Product | null,
    lines: readonly StoredCartLine[],
  ): boolean {
    return (
      (product?.attributes.length ?? 0) > 0 ||
      lines.some((line) => line.attributesKey !== '')
    );
  }

  /** What the cart holds of the product now, with the badge count. */
  private async productResult(
    owner: CartOwner,
    productId: number,
    { redirect = false, message }: { redirect?: boolean; message: string },
  ): Promise<SetProductQuantityResponseDto> {
    const [lines, total] = await Promise.all([
      this.cart.findProductLines(owner, CART, productId),
      this.cart.countProducts(owner, CART),
    ]);
    return {
      Data: {
        ProductId: productId,
        Quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
        RedirectToProductDetails: redirect,
        TotalShoppingCartProducts: total,
      },
      Message: message,
      ErrorList: [''],
    };
  }

  private productNotFound(productId: number): NotFoundException {
    return new NotFoundException({
      message: PRODUCT_NOT_FOUND_MESSAGE,
      errors: [`There is no product with id ${productId}`],
    });
  }

  /**
   * Every line priced with the shopper's discounts and checked against the
   * product as it is now. Lines are never dropped silently: one that cannot
   * be bought stays, with warnings, until the customer removes it.
   */
  private async buildCart(shopper: Shopper): Promise<CartDto> {
    const [{ lines, products, variants, discounts }, { store, storefront }] =
      await Promise.all([this.priceCart(shopper), this.settings.getSettings()]);
    return toCartDto(
      lines.map((line) => line.item),
      {
        shoppingCartEnabled: storefront.shoppingCartEnabled,
        orderMinimumSubtotal: store.orderMinimumSubtotal,
        freeShippingOverAmount: store.freeShippingOverAmount,
        freeShippingProductIds: new Set(
          products
            .filter((product) => product.isFreeShipping)
            .map((product) => product.productId),
        ),
        freeShippingVariantIds: new Set(
          variants
            .filter((variant) => variant.isFreeShipping)
            .map((variant) => variant.variantId),
        ),
      },
      discounts,
    );
  }

  private async priceCart(shopper: Shopper): Promise<PricedCart> {
    const [lines, { calculator, coupons }] = await Promise.all([
      this.cart.findByOwner(shopper.owner, CART),
      this.discounts.forShopper(shopper),
    ]);
    const products = await this.products.findPublishedByIds(
      lines.map((line) => line.productId),
    );
    const byId = new Map(products.map((p) => [p.productId, p]));
    const variants = await this.catalog.byRowIds(
      lines.flatMap((line) => line.variantRowId ?? []),
    );
    const byRowId = new Map(variants.map((v) => [v.variantRowId, v]));
    const at = new Date();
    const resolved = lines.map((line) => {
      const product = byId.get(line.productId) ?? null;
      const resolution = product
        ? this.variants.resolve(product, line.attributes)
        : null;
      return { line, product, resolution };
    });
    const besides = otherLines(
      resolved.map(({ line, product, resolution }) =>
        stockedLine(line.quantity, product, resolution),
      ),
    );

    return {
      lines: resolved.map(({ line, product, resolution }, index) => ({
        item: line.variantRowId
          ? toVariantCartItemDto(line, byRowId.get(line.variantRowId), at)
          : toCartItemDto(line, product, resolution, {
              discounts: calculator,
              otherLines: besides[index],
            }),
      })),
      products,
      variants,
      discounts: { calculator, coupons, products },
    };
  }

  /**
   * What the owner's cart holds of the product, in every line, and of the
   * stock `stockKey` names; without the line `exceptLineId`.
   */
  private async heldInCart(
    owner: CartOwner,
    product: Product,
    stockKey: string | null,
    exceptLineId?: number,
    session?: Transaction,
  ): Promise<CartQuantities> {
    const lines = await this.cart.findProductLines(
      owner,
      CART,
      product.productId,
      session,
    );
    return heldOf(
      lines
        .filter((line) => line.id !== exceptLineId)
        .map((line) =>
          stockedLine(
            line.quantity,
            product,
            this.variants.resolve(product, line.attributes),
          ),
        ),
      product.productId,
      stockKey,
    );
  }

  /** Throws unless the shopping cart is on. */
  async assertCartEnabled(): Promise<void> {
    if (!(await this.settings.getStorefrontSettings()).shoppingCartEnabled) {
      throw cannotAddToCart(CART_DISABLED_WARNING);
    }
  }

  private respond(cart: CartDto, message: string): CartResponseDto {
    return { Data: cart, Message: message, ErrorList: [''] };
  }

  private cannotUpdate(...errors: string[]): BadRequestException {
    return new BadRequestException({ message: CANNOT_UPDATE_MESSAGE, errors });
  }
}
