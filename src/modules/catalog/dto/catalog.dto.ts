import { ApiProperty } from '@nestjs/swagger';
import { ProductOverviewDto } from './product-overview.dto.js';

/** A category in the menu, with its visible subcategories. */
export class CategoryTreeDto {
  @ApiProperty({ example: 4 })
  Id: number;

  @ApiProperty({ example: 'Notebooks' })
  Name: string;

  @ApiProperty({ example: 'notebooks' })
  SeName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  PictureUrl: string | null;

  @ApiProperty({
    example: true,
    description: "Shown in the website's top menu.",
  })
  IncludeInTopMenu: boolean;

  @ApiProperty({ example: false, description: 'Shown on the home page.' })
  ShowOnHomepage: boolean;

  @ApiProperty({
    type: () => [CategoryTreeDto],
    description: 'Visible subcategories, in display order.',
  })
  SubCategories: CategoryTreeDto[];
}

/** Body of `GET /catalog/categories`. */
export class CategoryTreeResponseDto {
  @ApiProperty({
    type: () => [CategoryTreeDto],
    description: 'The top-level categories, in display order.',
  })
  Data: CategoryTreeDto[];

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** A category to link to: in a breadcrumb or among subcategories. */
export class CategoryLinkDto {
  @ApiProperty({ example: 1 })
  Id: number;

  @ApiProperty({ example: 'Stationery' })
  Name: string;

  @ApiProperty({ example: 'stationery' })
  SeName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  PictureUrl: string | null;
}

/** A brand in the brand list. */
export class ManufacturerOverviewDto {
  @ApiProperty({ example: 6 })
  Id: number;

  @ApiProperty({ example: 'Matador' })
  Name: string;

  @ApiProperty({ example: 'matador' })
  SeName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<p>Pens, erasers and more.</p>',
    description: 'HTML.',
  })
  Description: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  PictureUrl: string | null;
}

/** Body of `GET /catalog/manufacturers`. */
export class ManufacturerListResponseDto {
  @ApiProperty({ type: () => [ManufacturerOverviewDto] })
  Data: ManufacturerOverviewDto[];

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** One page of products. */
export class PagedProductsDto {
  @ApiProperty({ type: () => [ProductOverviewDto] })
  Items: ProductOverviewDto[];

  @ApiProperty({ example: 1 })
  PageNumber: number;

  @ApiProperty({ example: 20 })
  PageSize: number;

  @ApiProperty({ example: 42, description: 'Products on every page.' })
  TotalItems: number;

  @ApiProperty({ example: 3, description: '0 when there are no products.' })
  TotalPages: number;
}

export class PriceRangeDto {
  @ApiProperty({ example: 15 })
  Min: number;

  @ApiProperty({ example: 1450 })
  Max: number;
}

export class FilterOptionDto {
  @ApiProperty({ example: 6 })
  Id: number;

  @ApiProperty({ example: 'Matador' })
  Name: string;
}

export class SpecificationFilterDto {
  @ApiProperty({ example: 'Material' })
  Name: string;

  @ApiProperty({ type: [String], example: ['Canvas', 'Rubber'] })
  Values: string[];
}

/**
 * What the list can be narrowed by, over all its products whatever filters
 * are applied, so the app can show every choice.
 */
export class CatalogFiltersDto {
  @ApiProperty({
    type: () => PriceRangeDto,
    nullable: true,
    description: 'Lowest and highest base price; null without products.',
  })
  PriceRange: PriceRangeDto | null;

  @ApiProperty({
    type: () => [FilterOptionDto],
    description: 'Brands, for `ManufacturerIds`.',
  })
  Manufacturers: FilterOptionDto[];

  @ApiProperty({
    type: () => [SpecificationFilterDto],
    description: 'Specification values, for `Spec=Name:Value`.',
  })
  Specifications: SpecificationFilterDto[];
}

/** The category page. */
export class CategoryProductsDto {
  @ApiProperty({ example: 4 })
  Id: number;

  @ApiProperty({ example: 'Notebooks' })
  Name: string;

  @ApiProperty({ example: 'notebooks' })
  SeName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'HTML.',
  })
  Description: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  PictureUrl: string | null;

  @ApiProperty({
    type: () => [CategoryLinkDto],
    description: 'From the top-level category down to this one.',
  })
  Breadcrumb: CategoryLinkDto[];

  @ApiProperty({ type: () => [CategoryLinkDto] })
  SubCategories: CategoryLinkDto[];

  @ApiProperty({
    type: () => PagedProductsDto,
    description: 'Products of the category and all its subcategories.',
  })
  Products: PagedProductsDto;

  @ApiProperty({ type: () => CatalogFiltersDto })
  Filters: CatalogFiltersDto;
}

export class CategoryProductsResponseDto {
  @ApiProperty({ type: () => CategoryProductsDto })
  Data: CategoryProductsDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** The brand page. */
export class ManufacturerProductsDto extends ManufacturerOverviewDto {
  @ApiProperty({ type: () => PagedProductsDto })
  Products: PagedProductsDto;

  @ApiProperty({ type: () => CatalogFiltersDto })
  Filters: CatalogFiltersDto;
}

export class ManufacturerProductsResponseDto {
  @ApiProperty({ type: () => ManufacturerProductsDto })
  Data: ManufacturerProductsDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** The search results page. */
export class SearchProductsDto {
  @ApiProperty({ example: 'notebook', description: 'The words searched for.' })
  Q: string;

  @ApiProperty({ type: () => PagedProductsDto })
  Products: PagedProductsDto;

  @ApiProperty({ type: () => CatalogFiltersDto })
  Filters: CatalogFiltersDto;
}

export class SearchProductsResponseDto {
  @ApiProperty({ type: () => SearchProductsDto })
  Data: SearchProductsDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
