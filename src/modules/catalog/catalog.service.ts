import { Injectable, NotFoundException } from '@nestjs/common';
import type { PageRequest } from '../../common/paging.js';
import {
  type DiscountCalculator,
  discountedPrice,
} from '../discount/discount-engine.js';
import { DiscountService } from '../discount/discount.service.js';
import {
  CATEGORY_NOT_FOUND_MESSAGE,
  FEATURED_PRODUCTS_LIMIT,
  MANUFACTURER_NOT_FOUND_MESSAGE,
} from './catalog.constants.js';
import {
  toCatalogFiltersDto,
  toCategoryLinkDto,
  toCategoryTreeDto,
  toManufacturerOverviewDto,
  toPagedProductsDto,
  toProductOverviewDto,
} from './catalog.mapper.js';
import {
  type CatalogFilters,
  type CatalogScope,
  ProductSorting,
  type SpecificationFilter,
} from './catalog-query.js';
import {
  buildCategoryTree,
  findCategoryPath,
  subtreeIds,
} from './category-tree.js';
import { CategoryRepository } from './category.repository.js';
import type {
  CatalogFiltersDto,
  CategoryProductsResponseDto,
  CategoryTreeResponseDto,
  ManufacturerListResponseDto,
  ManufacturerProductsResponseDto,
  PagedProductsDto,
  SearchProductsResponseDto,
} from './dto/catalog.dto.js';
import type {
  CatalogProductsQueryDto,
  CatalogSearchQueryDto,
} from './dto/catalog-query.dto.js';
import type { ProductOverviewDto } from './dto/product-overview.dto.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { overviewPrice } from './overview-price.js';
import { ProductVariantResolver } from './product-variant.resolver.js';
import { ProductRepository } from './product.repository.js';
import type { Product } from './schemas/product.schema.js';

/** `Material:Canvas` strings to filters, one per name, values in order. */
export function toSpecificationFilters(
  specs: readonly string[] = [],
): SpecificationFilter[] {
  const byName = new Map<string, string[]>();
  for (const spec of specs) {
    const separator = spec.indexOf(':');
    const name = spec.slice(0, separator).trim();
    const value = spec.slice(separator + 1).trim();
    const values = byName.get(name) ?? [];
    if (!values.includes(value)) values.push(value);
    byName.set(name, values);
  }
  return [...byName].map(([name, values]) => ({ name, values }));
}

interface ProductList {
  Products: PagedProductsDto;
  Filters: CatalogFiltersDto;
}

/**
 * The storefront catalog, as nopCommerce's catalog pages: the category menu,
 * brand list, category and brand pages, search and the home page's featured
 * products. Only published, not deleted categories, brands and products
 * appear.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly products: ProductRepository,
    private readonly manufacturers: ManufacturerRepository,
    private readonly categories: CategoryRepository,
    private readonly variants: ProductVariantResolver,
    private readonly discounts: DiscountService,
  ) {}

  /** The visible categories as a tree, for the menu. */
  async listCategories(): Promise<CategoryTreeResponseDto> {
    const tree = buildCategoryTree(await this.categories.findAll());
    return this.respond(tree.map(toCategoryTreeDto));
  }

  /**
   * A category page: the category, its breadcrumb and subcategories, and a
   * page of the products in it or any of its subcategories.
   * @throws NotFoundException when the category is missing or hidden.
   */
  async getCategoryProducts(
    categoryId: number,
    query: CatalogProductsQueryDto,
  ): Promise<CategoryProductsResponseDto> {
    const tree = buildCategoryTree(await this.categories.findAll());
    const path = findCategoryPath(tree, categoryId);
    if (!path) {
      throw new NotFoundException({
        message: CATEGORY_NOT_FOUND_MESSAGE,
        errors: [`There is no category with id ${categoryId}`],
      });
    }
    const node = path[path.length - 1];
    const list = await this.productList(
      { categoryIds: subtreeIds(node) },
      query,
    );

    const { category } = node;
    return this.respond({
      Id: category.categoryId,
      Name: category.name,
      SeName: category.seName,
      Description: category.description,
      PictureUrl: category.pictureUrl,
      Breadcrumb: path.map((step) => toCategoryLinkDto(step.category)),
      SubCategories: node.children.map((child) =>
        toCategoryLinkDto(child.category),
      ),
      ...list,
    });
  }

  /** The published brands, in display order. */
  async listManufacturers(): Promise<ManufacturerListResponseDto> {
    const manufacturers = await this.manufacturers.findPublished();
    return this.respond(manufacturers.map(toManufacturerOverviewDto));
  }

  /**
   * A brand page with a page of its products.
   * @throws NotFoundException when the brand is missing or hidden.
   */
  async getManufacturerProducts(
    manufacturerId: number,
    query: CatalogProductsQueryDto,
  ): Promise<ManufacturerProductsResponseDto> {
    const manufacturer =
      await this.manufacturers.findPublishedById(manufacturerId);
    if (!manufacturer) {
      throw new NotFoundException({
        message: MANUFACTURER_NOT_FOUND_MESSAGE,
        errors: [`There is no manufacturer with id ${manufacturerId}`],
      });
    }
    const list = await this.productList({ manufacturerId }, query);
    return this.respond({
      ...toManufacturerOverviewDto(manufacturer),
      ...list,
    });
  }

  /** A page of the products matching the words in `q`, best match first. */
  async search(
    query: CatalogSearchQueryDto,
  ): Promise<SearchProductsResponseDto> {
    const list = await this.productList({ text: query.q }, query);
    return this.respond({ Q: query.q, ...list });
  }

  /** The featured products, in display order, for the home page. */
  async featuredProducts(): Promise<ProductOverviewDto[]> {
    const [page, discounts] = await Promise.all([
      this.products.findCatalogPage(
        { showOnHomepage: true },
        {},
        ProductSorting.Position,
        { pageNumber: 1, pageSize: FEATURED_PRODUCTS_LIMIT },
      ),
      this.discounts.forAnyone(),
    ]);
    return page.items.map((product) => this.toOverview(product, discounts));
  }

  private async productList(
    scope: CatalogScope,
    query: CatalogProductsQueryDto,
  ): Promise<ProductList> {
    const filters: CatalogFilters = {
      manufacturerIds: query.ManufacturerIds,
      priceMin: query.PriceMin,
      priceMax: query.PriceMax,
      specifications: toSpecificationFilters(query.Spec),
    };
    const request: PageRequest = {
      pageNumber: query.PageNumber,
      pageSize: query.PageSize,
    };
    const [page, options, discounts] = await Promise.all([
      this.products.findCatalogPage(scope, filters, query.OrderBy, request),
      this.products.findFilterOptions(scope),
      this.discounts.forAnyone(),
    ]);
    // A brand page needs no brand filter.
    const brandIds =
      scope.manufacturerId === undefined ? options.manufacturerIds : [];
    const manufacturers = await this.manufacturers.findPublishedByIds(brandIds);

    return {
      Products: toPagedProductsDto(page, request, (product) =>
        this.toOverview(product, discounts),
      ),
      Filters: toCatalogFiltersDto(options, manufacturers),
    };
  }

  /**
   * A product in a list, at its lowest price less the discounts anyone gets.
   * Prices for coupon codes and customer roles show on the product page and
   * in the cart; price filters and sorting use the price before discounts.
   */
  private toOverview(
    product: Product,
    discounts: DiscountCalculator,
  ): ProductOverviewDto {
    const price = overviewPrice(product, this.variants);
    return toProductOverviewDto(product, {
      ...price,
      ...discountedPrice(discounts, product, price.price, price.oldPrice),
    });
  }

  private respond<T>(data: T): {
    Data: T;
    Message: string;
    ErrorList: string[];
  } {
    return { Data: data, Message: '', ErrorList: [''] };
  }
}
