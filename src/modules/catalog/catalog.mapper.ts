import {
  type Page,
  type PageRequest,
  totalPages,
} from '../../common/paging.js';
import { toPictureModel } from '../product/product.mapper.js';
import type { CatalogFilterOptions } from './catalog-query.js';
import type { CategoryNode } from './category-tree.js';
import { byDisplayOrder } from './display-order.js';
import { hasStock, type OverviewPrice } from './overview-price.js';
import { formatPrice, priceBlock } from './price.formatter.js';
import type { Category } from './schemas/category.schema.js';
import type { Manufacturer } from './schemas/manufacturer.schema.js';
import type { Product } from './schemas/product.schema.js';
import type {
  CatalogFiltersDto,
  CategoryLinkDto,
  CategoryTreeDto,
  ManufacturerOverviewDto,
  PagedProductsDto,
} from './dto/catalog.dto.js';
import type { ProductOverviewDto } from './dto/product-overview.dto.js';

/** A product in a list, at its lowest price. */
export function toProductOverviewDto(
  product: Product,
  price: OverviewPrice,
): ProductOverviewDto {
  const prices = priceBlock(price.price, price.oldPrice);
  const picture = byDisplayOrder(product.pictures)[0];
  return {
    Id: product.productId,
    Name: product.name,
    SeName: product.seName,
    ShortDescription: product.shortDescription,
    Sku: product.sku,
    DefaultPictureModel: picture ? toPictureModel(picture) : null,
    ...prices,
    FormattedPrice: price.priceVaries
      ? `From ${formatPrice(prices.Price)}`
      : prices.FormattedPrice,
    PriceFrom: price.priceVaries,
    InStock: hasStock(product),
    MarkAsNew: product.markAsNew,
    IsFreeShipping: product.isFreeShipping,
    DisableBuyButton: product.disableBuyButton,
    OrderMinimumQuantity: product.orderMinimumQuantity,
    OrderMaximumQuantity: product.orderMaximumQuantity,
    RequiresAttributes: product.attributes.some(
      (attribute) => attribute.isRequired,
    ),
  };
}

export function toCategoryTreeDto(node: CategoryNode): CategoryTreeDto {
  return {
    Id: node.category.categoryId,
    Name: node.category.name,
    SeName: node.category.seName,
    PictureUrl: node.category.pictureUrl,
    IncludeInTopMenu: node.category.includeInTopMenu,
    ShowOnHomepage: node.category.showOnHomepage,
    SubCategories: node.children.map(toCategoryTreeDto),
  };
}

export function toCategoryLinkDto(category: Category): CategoryLinkDto {
  return {
    Id: category.categoryId,
    Name: category.name,
    SeName: category.seName,
    PictureUrl: category.pictureUrl,
  };
}

export function toManufacturerOverviewDto(
  manufacturer: Manufacturer,
): ManufacturerOverviewDto {
  return {
    Id: manufacturer.manufacturerId,
    Name: manufacturer.name,
    SeName: manufacturer.seName,
    Description: manufacturer.description,
    PictureUrl: manufacturer.pictureUrl,
  };
}

export function toPagedProductsDto(
  page: Page<Product>,
  request: PageRequest,
  toOverview: (product: Product) => ProductOverviewDto,
): PagedProductsDto {
  return {
    Items: page.items.map(toOverview),
    PageNumber: request.pageNumber,
    PageSize: request.pageSize,
    TotalItems: page.totalCount,
    TotalPages: totalPages(page.totalCount, request.pageSize),
  };
}

/**
 * The filter choices. `manufacturers` are the visible brands among the
 * options' ids, in display order; hidden brands are left out.
 */
export function toCatalogFiltersDto(
  options: CatalogFilterOptions,
  manufacturers: readonly Manufacturer[],
): CatalogFiltersDto {
  return {
    PriceRange: options.priceRange
      ? { Min: options.priceRange.min, Max: options.priceRange.max }
      : null,
    Manufacturers: manufacturers.map((manufacturer) => ({
      Id: manufacturer.manufacturerId,
      Name: manufacturer.name,
    })),
    Specifications: options.specifications.map((specification) => ({
      Name: specification.name,
      Values: specification.values,
    })),
  };
}
