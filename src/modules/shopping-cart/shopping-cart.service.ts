import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { STORE_FEATURES } from '../../shared/constants/store.constants.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../catalog/catalog.constants.js';
import { toAttributeSelections } from '../catalog/dto/selected-attribute.dto.js';
import {
  ProductVariantResolver,
  type ResolvedVariant,
} from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import type { CartOwner } from './cart-owner.js';
import type {
  AddToCartRequestDto,
  AddToCartResponseDto,
} from './dto/add-to-cart.dto.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';

export const PRODUCT_ADDED_TO_CART_MESSAGE =
  'The product has been added to your shopping cart';
const CANNOT_ADD_MESSAGE = 'The product could not be added to the cart';

/** Throws 400 in the mobile envelope with these field-level errors. */
const cannotAdd = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: CANNOT_ADD_MESSAGE, errors });

@Injectable()
export class ShoppingCartService {
  constructor(
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly cart: ShoppingCartRepository,
  ) {}

  /**
   * Adds a product with its selected attribute values to the owner's cart.
   * Adding the same product and values again raises that line's quantity.
   * @throws NotFoundException when the product does not exist or is hidden.
   * @throws BadRequestException when the cart or the product's buy button is
   *   off, the selection is invalid or incomplete, the variant is not sold,
   *   or the quantity breaks the product's limits or its stock.
   */
  async addToCart(
    owner: CartOwner,
    request: AddToCartRequestDto,
    now: Date = new Date(),
  ): Promise<AddToCartResponseDto> {
    const { ProductId, Quantity, Attributes } = request.Data;

    if (!STORE_FEATURES.ShoppingCartEnabled) {
      throw cannotAdd('The shopping cart is disabled');
    }
    const product = await this.products.findPublished(ProductId);
    if (!product) {
      throw new NotFoundException({
        message: PRODUCT_NOT_FOUND_MESSAGE,
        errors: [`There is no product with id ${ProductId}`],
      });
    }
    if (product.disableBuyButton) {
      throw cannotAdd(`${product.name} cannot be bought at the moment`);
    }

    const resolution = this.variants.resolve(
      product,
      toAttributeSelections(Attributes),
    );
    if (!resolution.ok) throw cannotAdd(...resolution.errors);
    const variant = resolution.variant;
    this.assertBuyable(product, variant);

    const line = {
      productId: product.productId,
      attributes: variant.selections,
      attributesKey: variant.selectionKey,
    };
    const inCart = await this.cart.findLineQuantity(owner, line);
    this.assertQuantity(product, variant, inCart, Quantity);

    let lineQuantity: number;
    try {
      lineQuantity = await this.cart.addQuantity(
        owner,
        line,
        Quantity,
        product.orderMaximumQuantity,
        now,
      );
    } catch (error) {
      if (error instanceof CartLineLimitError) {
        throw cannotAdd(
          `You can buy at most ${error.maxQuantity} of this product`,
        );
      }
      throw error;
    }

    return {
      Data: {
        ProductId: product.productId,
        Quantity: lineQuantity,
        TotalShoppingCartProducts: await this.cart.countProducts(owner),
      },
      Message: PRODUCT_ADDED_TO_CART_MESSAGE,
      ErrorList: [''],
    };
  }

  private assertBuyable(product: Product, variant: ResolvedVariant): void {
    if (!variant.isSelectionComplete) {
      const names = new Map(
        product.attributes.map((attribute) => [
          attribute.attributeId,
          attribute.name,
        ]),
      );
      throw cannotAdd(
        ...variant.missingAttributeIds.map(
          (attributeId) => `Please select ${names.get(attributeId)}`,
        ),
      );
    }
    if (!variant.isAvailable) {
      throw cannotAdd('This combination of options is not available');
    }
  }

  /** The line after adding must respect the order limits and the stock. */
  private assertQuantity(
    product: Product,
    variant: ResolvedVariant,
    inCart: number,
    quantity: number,
  ): void {
    const total = inCart + quantity;
    const alreadyInCart = inCart > 0 ? ` (${inCart} already in your cart)` : '';

    if (total < product.orderMinimumQuantity) {
      throw cannotAdd(
        `The minimum quantity for this product is ${product.orderMinimumQuantity}`,
      );
    }
    if (total > product.orderMaximumQuantity) {
      throw cannotAdd(
        `You can buy at most ${product.orderMaximumQuantity} of this product${alreadyInCart}`,
      );
    }
    if (!variant.inStock) {
      throw cannotAdd('This product is out of stock');
    }
    if (total > variant.stockQuantity) {
      throw cannotAdd(
        `Only ${variant.stockQuantity} left in stock${alreadyInCart}`,
      );
    }
  }
}
