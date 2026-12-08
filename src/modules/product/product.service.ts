import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../catalog/catalog.constants.js';
import { toAttributeSelections } from '../catalog/dto/selected-attribute.dto.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import {
  ProductVariantResolver,
  type ResolvedVariant,
} from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  type DiscountCalculator,
  discountedPrice,
} from '../discount/discount-engine.js';
import { DiscountService } from '../discount/discount.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { Shopper } from '../shopping-cart/cart-owner.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import type {
  AttributeChangeRequestDto,
  AttributeChangeResponseDto,
} from './dto/attribute-change.dto.js';
import type { ProductDetailsResponseDto } from './dto/product-details.dto.js';
import { toProductDetailsDto, toProductVariantDto } from './product.mapper.js';

/** The variant at its price less the product's discount, if it has one. */
const withDiscount = (
  calculator: DiscountCalculator,
  product: Product,
  variant: ResolvedVariant,
): ResolvedVariant => ({
  ...variant,
  ...discountedPrice(calculator, product, variant.price, variant.oldPrice),
});

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    private readonly products: ProductRepository,
    private readonly manufacturers: ManufacturerRepository,
    private readonly variants: ProductVariantResolver,
    private readonly cart: ShoppingCartRepository,
    private readonly discounts: DiscountService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly settings: SettingsService,
  ) {}

  /**
   * The product page, priced for the pre-selected attribute values with the
   * shopper's discounts, with the number of items in the caller's cart and
   * whether their wishlist has the product.
   * @throws NotFoundException when the product does not exist or is hidden.
   */
  async getDetails(
    productId: number,
    shopper: Shopper,
  ): Promise<ProductDetailsResponseDto> {
    const { owner } = shopper;
    const [
      product,
      totalShoppingCartProducts,
      inWishlist,
      discounts,
      storefront,
    ] = await Promise.all([
      this.findProduct(productId),
      this.cart.countProducts(owner, ShoppingCartType.ShoppingCart),
      this.cart.hasProduct(owner, ShoppingCartType.Wishlist, productId),
      this.discounts.forShopper(shopper),
      this.settings.getStorefrontSettings(),
    ]);
    const manufacturers = await this.manufacturers.findPublishedByIds(
      product.manufacturerIds,
    );
    const variant = withDiscount(
      discounts.calculator,
      product,
      this.initialVariant(product),
    );

    return {
      Data: toProductDetailsDto(product, variant, {
        manufacturers,
        websiteUrl: this.config.get('store.websiteUrl', { infer: true }),
        totalShoppingCartProducts,
        isInWishlist: storefront.wishlistEnabled && inWishlist,
        storefront,
      }),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Price (with the shopper's discounts), SKU, stock and picture for the
   * customer's selection, which may be partial.
   * @throws NotFoundException when the product does not exist or is hidden.
   * @throws BadRequestException when a selected attribute or value is not the
   *   product's, or a single-choice attribute gets several values.
   */
  async changeAttributes(
    productId: number,
    request: AttributeChangeRequestDto,
    shopper: Shopper,
  ): Promise<AttributeChangeResponseDto> {
    const [product, discounts] = await Promise.all([
      this.findProduct(productId),
      this.discounts.forShopper(shopper),
    ]);
    const resolution = this.variants.resolve(
      product,
      toAttributeSelections(request.Data.Attributes),
    );
    if (!resolution.ok) {
      throw new BadRequestException({
        message: 'Invalid product attributes',
        errors: resolution.errors,
      });
    }

    return {
      Data: toProductVariantDto(
        product,
        withDiscount(discounts.calculator, product, resolution.variant),
      ),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * The variant for the pre-selected values. Those come from the product, so
   * they only fail on inconsistent data; the page then starts with nothing
   * selected instead of failing.
   */
  private initialVariant(product: Product): ResolvedVariant {
    const resolution = this.variants.resolve(
      product,
      this.variants.preselected(product),
    );
    if (resolution.ok) return resolution.variant;

    this.logger.warn(
      `Product ${product.productId} has inconsistent pre-selected values: ${resolution.errors.join('; ')}`,
    );
    const empty = this.variants.resolve(product, []);
    if (!empty.ok) throw new Error('An empty selection cannot be invalid');
    return empty.variant;
  }

  private async findProduct(productId: number): Promise<Product> {
    const product = await this.products.findPublished(productId);
    if (!product) {
      throw new NotFoundException({
        message: PRODUCT_NOT_FOUND_MESSAGE,
        errors: [`There is no product with id ${productId}`],
      });
    }
    return product;
  }
}
