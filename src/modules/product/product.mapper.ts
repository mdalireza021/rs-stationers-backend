import {
  STORE_FEATURES,
  STORE_RETURN_POLICY,
} from '../../shared/constants/store.constants.js';
import { byDisplayOrder } from '../catalog/display-order.js';
import {
  formatPriceAdjustment,
  priceBlock,
} from '../catalog/price.formatter.js';
import type { ResolvedVariant } from '../catalog/product-variant.resolver.js';
import type { Manufacturer } from '../catalog/schemas/manufacturer.schema.js';
import type {
  Product,
  ProductPicture,
} from '../catalog/schemas/product.schema.js';
import type { ProductDetailsDto } from './dto/product-details.dto.js';
import type {
  PictureModelDto,
  ProductVariantDto,
} from './dto/product-variant.dto.js';

/** Data from outside the product that its page shows. */
export interface ProductPageContext {
  manufacturers: Manufacturer[];
  /** Website base URL without a trailing slash, or null. */
  websiteUrl: string | null;
  totalShoppingCartProducts: number;
}

/**
 * A URL slug in any script: `Back to School` → `back-to-school`,
 * `স্কুল ব্যাগ` → `স্কুল-ব্যাগ`. Letters (with their combining marks, which
 * Bangla needs) and digits are kept; everything else becomes one hyphen.
 */
export const slugify = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

export function toPictureModel(picture: ProductPicture): PictureModelDto {
  return {
    Id: picture.pictureId,
    ImageUrl: picture.imageUrl,
    ThumbImageUrl: picture.thumbImageUrl ?? picture.imageUrl,
    FullSizeImageUrl: picture.fullSizeImageUrl ?? picture.imageUrl,
    Title: picture.title,
    AlternateText: picture.alternateText,
  };
}

function stockAvailability(variant: ResolvedVariant): string {
  if (variant.isSelectionComplete && !variant.isAvailable) {
    return 'This combination of options is not available';
  }
  if (!variant.inStock) return 'Out of stock';
  if (!variant.isSelectionComplete) return 'Choose all required options';
  return `${variant.stockQuantity} in stock`;
}

/** The selection-dependent part of the product page. */
export function toProductVariantDto(
  product: Product,
  variant: ResolvedVariant,
): ProductVariantDto {
  // A picture id the product lacks (bad data) falls back to the main picture.
  const picture =
    product.pictures.find(
      (candidate) => candidate.pictureId === variant.pictureId,
    ) ?? byDisplayOrder(product.pictures)[0];
  return {
    ProductId: product.productId,
    Sku: variant.sku,
    ...priceBlock(variant.price, variant.oldPrice),
    InStock: variant.inStock,
    StockQuantity: variant.stockQuantity,
    StockAvailability: stockAvailability(variant),
    DefaultPictureModel: picture ? toPictureModel(picture) : null,
    IsSelectionComplete: variant.isSelectionComplete,
    MissingAttributeIds: variant.missingAttributeIds,
    CustomProperties: {},
  };
}

/** The whole product page, priced for `variant` (the pre-selected values). */
export function toProductDetailsDto(
  product: Product,
  variant: ResolvedVariant,
  context: ProductPageContext,
): ProductDetailsDto {
  const { CustomProperties, ...variantFields } = toProductVariantDto(
    product,
    variant,
  );

  return {
    Id: product.productId,
    Name: product.name,
    SeName: product.seName,
    ShareUrl: context.websiteUrl
      ? `${context.websiteUrl}/${encodeURIComponent(product.seName)}`
      : null,
    ShortDescription: product.shortDescription,
    FullDescription: product.fullDescription,
    PictureModels: byDisplayOrder(product.pictures).map(toPictureModel),
    ...variantFields,
    IsFreeShipping: product.isFreeShipping,
    DeliveryDate: product.deliveryDate,
    ReturnPolicy: STORE_RETURN_POLICY,
    Manufacturers: context.manufacturers.map((manufacturer) => ({
      Id: manufacturer.manufacturerId,
      Name: manufacturer.name,
      SeName: manufacturer.seName,
      PictureUrl: manufacturer.pictureUrl,
    })),
    Specifications: byDisplayOrder(product.specifications).map(
      (specification) => ({
        Name: specification.name,
        Value: specification.value,
      }),
    ),
    ProductTags: product.tags.map((tag) => ({
      Name: tag,
      SeName: slugify(tag),
    })),
    Attributes: byDisplayOrder(product.attributes).map((attribute) => ({
      Id: attribute.attributeId,
      Name: attribute.name,
      ControlType: attribute.controlType,
      IsRequired: attribute.isRequired,
      Values: byDisplayOrder(attribute.values).map((value) => ({
        Id: value.valueId,
        Name: value.name,
        ColorRgb: value.colorRgb,
        PriceAdjustment: value.priceAdjustment,
        FormattedPriceAdjustment: formatPriceAdjustment(value.priceAdjustment),
        IsPreSelected: value.isPreSelected,
        PictureId: value.pictureId,
      })),
    })),
    OrderMinimumQuantity: product.orderMinimumQuantity,
    OrderMaximumQuantity: product.orderMaximumQuantity,
    // No wishlist storage yet.
    IsInWishlist: false,
    WishlistEnabled: STORE_FEATURES.WishlistEnabled,
    ShoppingCartEnabled: STORE_FEATURES.ShoppingCartEnabled,
    DisableBuyButton:
      product.disableBuyButton || !STORE_FEATURES.ShoppingCartEnabled,
    TotalShoppingCartProducts: context.totalShoppingCartProducts,
    CustomProperties,
  };
}
