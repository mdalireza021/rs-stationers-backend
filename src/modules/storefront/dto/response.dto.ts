import { ApiProperty } from '@nestjs/swagger';
import { AVAILABILITIES, type Availability } from '../offer.js';

export class StorefrontBrandSummaryDto {
  @ApiProperty({ type: Number })
  BrandId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;

  @ApiProperty({ type: String, nullable: true })
  ImageUrl: string | null;
}

export class StorefrontProductCardDto {
  @ApiProperty({ type: Number })
  ProductId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;

  @ApiProperty({ type: () => StorefrontBrandSummaryDto, nullable: true })
  Brand: StorefrontBrandSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  ImageUrl: string | null;

  @ApiProperty({ type: String })
  Price: string;

  @ApiProperty({ type: String })
  RegularPrice: string;

  @ApiProperty({ type: Boolean })
  OnSale: boolean;

  @ApiProperty({ type: String })
  Currency: string;

  @ApiProperty({ enum: AVAILABILITIES })
  Availability: Availability;

  @ApiProperty({ type: String })
  MaxPrice: string;

  @ApiProperty({ type: Boolean })
  HasOptions: boolean;

  @ApiProperty({ type: Number, nullable: true })
  DefaultVariantId: number | null;

  @ApiProperty({ type: Boolean })
  IsFreeShipping: boolean;

  @ApiProperty({ type: Boolean })
  MarkAsNew: boolean;
}

export class StorefrontProductPageDto {
  @ApiProperty({ type: () => [StorefrontProductCardDto] })
  Items: StorefrontProductCardDto[];

  @ApiProperty({ type: Number })
  TotalCount: number;

  @ApiProperty({ type: Number })
  PageNumber: number;

  @ApiProperty({ type: Number })
  PageSize: number;

  @ApiProperty({ type: Number })
  TotalPages: number;
}

export class StorefrontImageDto {
  @ApiProperty({ type: String })
  Url: string;

  @ApiProperty({ type: String, nullable: true })
  ThumbUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  FullSizeUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  AltText: string | null;

  @ApiProperty({ type: String, nullable: true })
  Title: string | null;
}

export class StorefrontSpecificationDto {
  @ApiProperty({ type: String })
  Key: string;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String, nullable: true })
  Unit: string | null;

  @ApiProperty({ type: [String] })
  Values: string[];
}

export class StorefrontOptionValueDto {
  @ApiProperty({ type: Number })
  OptionId: number;

  @ApiProperty({ type: String })
  Value: string;

  @ApiProperty({ type: String, nullable: true })
  SwatchHex: string | null;
}

export class StorefrontOptionDto {
  @ApiProperty({ type: Number })
  AttributeId: number;

  @ApiProperty({ type: String })
  Key: string;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: () => [StorefrontOptionValueDto] })
  Values: StorefrontOptionValueDto[];
}

export class StorefrontVariantAttributeDto {
  @ApiProperty({ type: Number })
  AttributeId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: Number })
  OptionId: number;

  @ApiProperty({ type: String })
  Value: string;
}

export class StorefrontVariantDto {
  @ApiProperty({ type: Number })
  VariantId: number;

  @ApiProperty({ type: String })
  Sku: string;

  @ApiProperty({ type: Boolean })
  IsDefault: boolean;

  @ApiProperty({ type: [Number] })
  OptionIds: number[];

  @ApiProperty({ type: () => [StorefrontVariantAttributeDto] })
  Attributes: StorefrontVariantAttributeDto[];

  @ApiProperty({ type: String })
  Price: string;

  @ApiProperty({ type: String })
  RegularPrice: string;

  @ApiProperty({ type: Boolean })
  OnSale: boolean;

  @ApiProperty({ type: String })
  Currency: string;

  @ApiProperty({ enum: AVAILABILITIES })
  Availability: Availability;

  @ApiProperty({ type: String, nullable: true })
  SaleEndsAt: string | null;

  @ApiProperty({ type: () => [StorefrontImageDto] })
  Images: StorefrontImageDto[];

  @ApiProperty({ type: Number })
  MinQuantity: number;

  @ApiProperty({ type: Number })
  MaxQuantity: number;
}

export class StorefrontCategoryLinkDto {
  @ApiProperty({ type: Number })
  CategoryId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;
}

export class StorefrontProductDetailsDto {
  @ApiProperty({ type: Number })
  ProductId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;

  @ApiProperty({ type: String, nullable: true })
  ShortDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  Description: string | null;

  @ApiProperty({ type: () => StorefrontBrandSummaryDto, nullable: true })
  Brand: StorefrontBrandSummaryDto | null;

  @ApiProperty({ type: () => [StorefrontCategoryLinkDto] })
  Breadcrumb: StorefrontCategoryLinkDto[];

  @ApiProperty({ type: () => [StorefrontImageDto] })
  Images: StorefrontImageDto[];

  @ApiProperty({ type: () => [StorefrontSpecificationDto] })
  Specifications: StorefrontSpecificationDto[];

  @ApiProperty({ type: () => [StorefrontOptionDto] })
  Options: StorefrontOptionDto[];

  @ApiProperty({ type: () => [StorefrontVariantDto] })
  Variants: StorefrontVariantDto[];

  @ApiProperty({ type: Number })
  SelectedVariantId: number;

  @ApiProperty({ type: String })
  Price: string;

  @ApiProperty({ type: String })
  RegularPrice: string;

  @ApiProperty({ type: Boolean })
  OnSale: boolean;

  @ApiProperty({ type: String })
  Currency: string;

  @ApiProperty({ enum: AVAILABILITIES })
  Availability: Availability;

  @ApiProperty({ type: String })
  MaxPrice: string;

  @ApiProperty({ type: Boolean })
  IsFreeShipping: boolean;

  @ApiProperty({ type: String, nullable: true })
  DeliveryEstimate: string | null;

  @ApiProperty({ type: Boolean })
  MarkAsNew: boolean;

  @ApiProperty({ type: [String] })
  Tags: string[];

  @ApiProperty({ type: String, nullable: true })
  MetaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaKeywords: string | null;
}

export class StorefrontCategoryTreeDto {
  @ApiProperty({ type: Number })
  CategoryId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;

  @ApiProperty({ type: String, nullable: true })
  ImageUrl: string | null;

  @ApiProperty({ type: Boolean })
  ShowOnHomepage: boolean;

  @ApiProperty({ type: Boolean })
  IncludeInTopMenu: boolean;

  @ApiProperty({ type: () => [StorefrontCategoryTreeDto] })
  Children: StorefrontCategoryTreeDto[];
}

export class StorefrontCategoryDetailsDto {
  @ApiProperty({ type: Number })
  CategoryId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String })
  Slug: string;

  @ApiProperty({ type: String, nullable: true })
  ImageUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  Description: string | null;

  @ApiProperty({ type: () => [StorefrontCategoryLinkDto] })
  Breadcrumb: StorefrontCategoryLinkDto[];

  @ApiProperty({ type: () => [StorefrontCategoryTreeDto] })
  Subcategories: StorefrontCategoryTreeDto[];

  @ApiProperty({ type: String, nullable: true })
  MetaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaKeywords: string | null;
}

export class StorefrontPriceRangeDto {
  @ApiProperty({ type: String })
  Min: string;

  @ApiProperty({ type: String })
  Max: string;
}

export class StorefrontBrandFacetDto {
  @ApiProperty({ type: Number })
  BrandId: number;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: Number })
  Count: number;
}

export class StorefrontAttributeValueFacetDto {
  @ApiProperty({ type: String })
  Value: string;

  @ApiProperty({ type: String })
  Label: string;

  @ApiProperty({ type: String, nullable: true })
  SwatchHex: string | null;

  @ApiProperty({ type: Number })
  Count: number;
}

export class StorefrontAttributeFacetDto {
  @ApiProperty({ type: String })
  Key: string;

  @ApiProperty({ type: String })
  Name: string;

  @ApiProperty({ type: String, nullable: true })
  Unit: string | null;

  @ApiProperty({ type: () => [StorefrontAttributeValueFacetDto] })
  Values: StorefrontAttributeValueFacetDto[];
}

export class StorefrontFiltersDto {
  @ApiProperty({ type: () => StorefrontPriceRangeDto, nullable: true })
  PriceRange: StorefrontPriceRangeDto | null;

  @ApiProperty({ type: () => [StorefrontBrandFacetDto] })
  Brands: StorefrontBrandFacetDto[];

  @ApiProperty({ type: () => [StorefrontAttributeFacetDto] })
  Attributes: StorefrontAttributeFacetDto[];
}

export class StorefrontVariantCheckLineDto {
  @ApiProperty({ type: Number })
  VariantId: number;

  @ApiProperty({ type: Number })
  Quantity: number;

  @ApiProperty({ type: Boolean })
  CanPurchase: boolean;

  @ApiProperty({ type: String, nullable: true })
  Problem: string | null;

  @ApiProperty({ type: Number, nullable: true })
  ProductId: number | null;

  @ApiProperty({ type: String, nullable: true })
  ProductSlug: string | null;

  @ApiProperty({ type: String, nullable: true })
  Name: string | null;

  @ApiProperty({ type: String, nullable: true })
  Sku: string | null;

  @ApiProperty({ type: String, nullable: true })
  Price: string | null;

  @ApiProperty({ type: String, nullable: true })
  RegularPrice: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  OnSale: boolean | null;

  @ApiProperty({ type: String, nullable: true })
  LineTotal: string | null;

  @ApiProperty({ type: String, nullable: true })
  Currency: string | null;

  @ApiProperty({ enum: AVAILABILITIES, nullable: true })
  Availability: Availability | null;
}

export class StorefrontVariantCheckDto {
  @ApiProperty({ type: () => [StorefrontVariantCheckLineDto] })
  Items: StorefrontVariantCheckLineDto[];

  @ApiProperty({ type: Boolean })
  CanPurchaseAll: boolean;
}

export class StorefrontProductPageResponseDto {
  @ApiProperty({ type: () => StorefrontProductPageDto })
  Data: StorefrontProductPageDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontProductDetailsResponseDto {
  @ApiProperty({ type: () => StorefrontProductDetailsDto })
  Data: StorefrontProductDetailsDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontCategoryTreeResponseDto {
  @ApiProperty({ type: () => [StorefrontCategoryTreeDto] })
  Data: StorefrontCategoryTreeDto[];

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontCategoryDetailsResponseDto {
  @ApiProperty({ type: () => StorefrontCategoryDetailsDto })
  Data: StorefrontCategoryDetailsDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontBrandListResponseDto {
  @ApiProperty({ type: () => [StorefrontBrandSummaryDto] })
  Data: StorefrontBrandSummaryDto[];

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontFiltersResponseDto {
  @ApiProperty({ type: () => StorefrontFiltersDto })
  Data: StorefrontFiltersDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontVariantCheckResponseDto {
  @ApiProperty({ type: () => StorefrontVariantCheckDto })
  Data: StorefrontVariantCheckDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontRelatedProductsResponseDto {
  @ApiProperty({ type: () => [StorefrontProductCardDto] })
  Data: StorefrontProductCardDto[];

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}
