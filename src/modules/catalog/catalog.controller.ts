import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { CatalogService } from './catalog.service.js';
import {
  CategoryProductsResponseDto,
  CategoryTreeResponseDto,
  ManufacturerListResponseDto,
  ManufacturerProductsResponseDto,
  SearchProductsResponseDto,
} from './dto/catalog.dto.js';
import {
  CatalogProductsQueryDto,
  CatalogSearchQueryDto,
} from './dto/catalog-query.dto.js';

const OPEN_TO_ALL =
  'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid.';
const LIST_NOTE =
  'Products are paged (`PageNumber`, `PageSize`) and sorted by `OrderBy`. `PriceMin` and `PriceMax` filter by base price, `ManufacturerIds` by brand and `Spec=Name:Value` by specification. `Filters` lists every choice over the whole list, whatever filters are applied. Each product shows its lowest price; `PriceFrom` says other options cost more.';
const BAD_QUERY_DOCS = ApiBadRequestResponse({
  description:
    'The `deviceId` header, the id or the query is invalid. `ErrorList` says why.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.CATALOG)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  @ApiOperation({
    summary: 'Get the category tree',
    description: `${OPEN_TO_ALL} Returns the published categories as a tree, in display order. An unpublished category hides its subcategories.`,
  })
  @ApiOkResponse({
    description: 'The categories.',
    type: CategoryTreeResponseDto,
  })
  listCategories(): Promise<CategoryTreeResponseDto> {
    return this.catalogService.listCategories();
  }

  @Get('category/:categoryId/products')
  @ApiOperation({
    summary: 'Get a category page',
    description: `${OPEN_TO_ALL} Returns the category with its breadcrumb and subcategories, and the products of the category and all its subcategories. ${LIST_NOTE}`,
  })
  @ApiParam({
    name: 'categoryId',
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 4,
  })
  @ApiOkResponse({
    description: 'The category page.',
    type: CategoryProductsResponseDto,
  })
  @BAD_QUERY_DOCS
  @ApiNotFoundResponse({
    description: 'There is no such category, or it is hidden.',
    type: MobileErrorResponseDto,
  })
  getCategoryProducts(
    @Param('categoryId', ParsePositiveIntPipe) categoryId: number,
    @Query() query: CatalogProductsQueryDto,
  ): Promise<CategoryProductsResponseDto> {
    return this.catalogService.getCategoryProducts(categoryId, query);
  }

  @Get('manufacturers')
  @ApiOperation({
    summary: 'List brands',
    description: `${OPEN_TO_ALL} Returns the published brands, in display order.`,
  })
  @ApiOkResponse({
    description: 'The brands.',
    type: ManufacturerListResponseDto,
  })
  listManufacturers(): Promise<ManufacturerListResponseDto> {
    return this.catalogService.listManufacturers();
  }

  @Get('manufacturer/:manufacturerId/products')
  @ApiOperation({
    summary: 'Get a brand page',
    description: `${OPEN_TO_ALL} Returns the brand and its products. ${LIST_NOTE}`,
  })
  @ApiParam({
    name: 'manufacturerId',
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 6,
  })
  @ApiOkResponse({
    description: 'The brand page.',
    type: ManufacturerProductsResponseDto,
  })
  @BAD_QUERY_DOCS
  @ApiNotFoundResponse({
    description: 'There is no such brand, or it is hidden.',
    type: MobileErrorResponseDto,
  })
  getManufacturerProducts(
    @Param('manufacturerId', ParsePositiveIntPipe) manufacturerId: number,
    @Query() query: CatalogProductsQueryDto,
  ): Promise<ManufacturerProductsResponseDto> {
    return this.catalogService.getManufacturerProducts(manufacturerId, query);
  }

  @Get('search')
  @ApiOperation({
    summary: 'Search products',
    description: `${OPEN_TO_ALL} Finds products by the words in \`q\` (at least 2 characters) in their name, SKU, tags and short description. \`OrderBy=0\` sorts by relevance. ${LIST_NOTE}`,
  })
  @ApiOkResponse({
    description: 'The search results.',
    type: SearchProductsResponseDto,
  })
  @BAD_QUERY_DOCS
  search(
    @Query() query: CatalogSearchQueryDto,
  ): Promise<SearchProductsResponseDto> {
    return this.catalogService.search(query);
  }
}
