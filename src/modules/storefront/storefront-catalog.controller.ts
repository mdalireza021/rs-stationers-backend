import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { StorefrontCatalogService } from './catalog.service.js';
import {
  StorefrontFacetQueryDto,
  StorefrontProductFilterQueryDto,
} from './dto/query.dto.js';
import {
  StorefrontBrandListResponseDto,
  StorefrontCategoryDetailsResponseDto,
  StorefrontCategoryTreeResponseDto,
  StorefrontFiltersResponseDto,
  StorefrontProductPageResponseDto,
} from './dto/response.dto.js';
import { StorefrontProductsService } from './products.service.js';
import {
  badQueryDocs,
  notFound,
  OPEN_TO_ALL,
  respond,
  StorefrontController,
} from './storefront-docs.js';

const NO_CATEGORY = notFound('`CATEGORY_NOT_FOUND`.');

@StorefrontController()
@Controller('storefront')
export class StorefrontCatalogController {
  constructor(
    private readonly catalog: StorefrontCatalogService,
    private readonly products: StorefrontProductsService,
  ) {}

  @Get('categories')
  @ApiOperation({ summary: 'Category tree', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontCategoryTreeResponseDto })
  @badQueryDocs
  async categories() {
    return respond(await this.catalog.categoryTree());
  }

  @Get('categories/:slug')
  @ApiOperation({ summary: 'Category details', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontCategoryDetailsResponseDto })
  @badQueryDocs
  @NO_CATEGORY
  async category(@Param('slug') slug: string) {
    return respond(await this.catalog.category(slug));
  }

  @Get('categories/:slug/products')
  @ApiOperation({
    summary: 'Products of a category and its subcategories',
    description: OPEN_TO_ALL,
  })
  @ApiOkResponse({ type: StorefrontProductPageResponseDto })
  @badQueryDocs
  @NO_CATEGORY
  async categoryProducts(
    @Param('slug') slug: string,
    @Query() query: StorefrontProductFilterQueryDto,
  ) {
    const { CategoryId } = await this.catalog.category(slug);
    return respond(await this.products.list(query, CategoryId));
  }

  @Get('brands')
  @ApiOperation({ summary: 'Brands', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontBrandListResponseDto })
  @badQueryDocs
  async brands() {
    return respond(await this.catalog.brands());
  }

  @Get('filters')
  @ApiOperation({ summary: 'Filter choices', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontFiltersResponseDto })
  @badQueryDocs
  @NO_CATEGORY
  async filters(@Query() query: StorefrontFacetQueryDto) {
    return respond(await this.catalog.filters(query));
  }
}
