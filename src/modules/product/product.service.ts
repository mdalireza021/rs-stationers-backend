import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { PRODUCT_NOT_FOUND_MESSAGE } from '../catalog/catalog.constants.js';
import { toAttributeSelections } from '../catalog/dto/selected-attribute.dto.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import type { CartOwner } from '../shopping-cart/cart-owner.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type {
  AttributeChangeRequestDto,
  AttributeChangeResponseDto,
} from './dto/attribute-change.dto.js';
import type { ProductDetailsResponseDto } from './dto/product-details.dto.js';
import { toProductDetailsDto, toProductVariantDto } from './product.mapper.js';

@Injectable()
export class ProductService {
  constructor(
    private readonly products: ProductRepository,
    private readonly manufacturers: ManufacturerRepository,
    private readonly variants: ProductVariantResolver,
    private readonly cart: ShoppingCartRepository,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * The product page, priced for the pre-selected attribute values, with the
   * number of items in the caller's cart.
   * @throws NotFoundException when the product does not exist or is hidden.
   */
  async getDetails(
    productId: number,
    owner: CartOwner,
  ): Promise<ProductDetailsResponseDto> {
    const [product, totalShoppingCartProducts] = await Promise.all([
      this.findProduct(productId),
      this.cart.countProducts(owner),
    ]);
    const manufacturers = await this.manufacturers.findPublishedByIds(
      product.manufacturerIds,
    );

    const resolution = this.variants.resolve(
      product,
      this.variants.preselected(product),
    );
    if (!resolution.ok) {
      // Pre-selected values come from the product itself, so this is bad data.
      throw new InternalServerErrorException(
        `Product ${productId} has invalid pre-selected values: ${resolution.errors.join('; ')}`,
      );
    }

    return {
      Data: toProductDetailsDto(product, resolution.variant, {
        manufacturers,
        websiteUrl: this.config.get('store.websiteUrl', { infer: true }),
        totalShoppingCartProducts,
      }),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Price, SKU, stock and picture for the customer's selection, which may be
   * partial.
   * @throws NotFoundException when the product does not exist or is hidden.
   * @throws BadRequestException when a selected attribute or value is not the
   *   product's, or a single-choice attribute gets several values.
   */
  async changeAttributes(
    productId: number,
    request: AttributeChangeRequestDto,
  ): Promise<AttributeChangeResponseDto> {
    const product = await this.findProduct(productId);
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
      Data: toProductVariantDto(product, resolution.variant),
      Message: '',
      ErrorList: [''],
    };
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
