import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import {
  StorefrontPageQueryDto,
  StorefrontProductDetailsQueryDto,
  StorefrontProductListQueryDto,
  StorefrontVariantCheckRequestDto,
} from './dto/query.dto.js';
import {
  StorefrontProductDetailsResponseDto,
  StorefrontProductPageResponseDto,
  StorefrontRelatedProductsResponseDto,
  StorefrontVariantCheckResponseDto,
} from './dto/response.dto.js';
import { StorefrontProductsService } from './products.service.js';
import {
  badQueryDocs,
  notFound,
  OPEN_TO_ALL,
  respond,
  StorefrontController,
} from './storefront-docs.js';

const NO_PRODUCT = notFound('`PRODUCT_NOT_FOUND` or `VARIANT_NOT_FOUND`.');
const NO_CATEGORY = notFound('`CATEGORY_NOT_FOUND`.');

@StorefrontController()
@Controller('storefront')
export class StorefrontProductsController {
  constructor(private readonly products: StorefrontProductsService) {}

  @Get('products')
  @ApiOperation({
    summary: 'List, search and filter products',
    description: OPEN_TO_ALL,
  })
  @ApiOkResponse({ type: StorefrontProductPageResponseDto })
  @badQueryDocs
  @NO_CATEGORY
  async list(@Query() query: StorefrontProductListQueryDto) {
    return respond(await this.products.list(query));
  }

  @Get('products/:slug')
  @ApiOperation({
    summary: 'Product details',
    description: `${OPEN_TO_ALL} A former slug still answers; \`Slug\` is the current one.`,
  })
  @ApiOkResponse({ type: StorefrontProductDetailsResponseDto })
  @badQueryDocs
  @NO_PRODUCT
  async details(
    @Param('slug') slug: string,
    @Query() query: StorefrontProductDetailsQueryDto,
  ) {
    return respond(await this.products.details(slug, query.VariantId));
  }

  @Get('products/:slug/related')
  @ApiOperation({ summary: 'Related products', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontRelatedProductsResponseDto })
  @badQueryDocs
  @NO_PRODUCT
  async related(@Param('slug') slug: string) {
    return respond(await this.products.related(slug));
  }

  @Get('collections/featured')
  @ApiOperation({ summary: 'Featured products', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontProductPageResponseDto })
  @badQueryDocs
  async featured(@Query() query: StorefrontPageQueryDto) {
    return respond(await this.products.collection('featured', query));
  }

  @Get('collections/new-arrivals')
  @ApiOperation({ summary: 'New arrivals', description: OPEN_TO_ALL })
  @ApiOkResponse({ type: StorefrontProductPageResponseDto })
  @badQueryDocs
  async newArrivals(@Query() query: StorefrontPageQueryDto) {
    return respond(await this.products.collection('new-arrivals', query));
  }

  @Get('collections/best-selling')
  @ApiOperation({
    summary: 'Best-selling products',
    description: `${OPEN_TO_ALL} By units dispatched in the last 90 days.`,
  })
  @ApiOkResponse({ type: StorefrontProductPageResponseDto })
  @badQueryDocs
  async bestSelling(@Query() query: StorefrontPageQueryDto) {
    return respond(await this.products.collection('best-selling', query));
  }

  @Post('variants/check')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check variants before buying',
    description: `${OPEN_TO_ALL} The current price of each line and whether it can be bought. Holds no stock.`,
  })
  @ApiOkResponse({ type: StorefrontVariantCheckResponseDto })
  @badQueryDocs
  async check(@Body() request: StorefrontVariantCheckRequestDto) {
    return respond(await this.products.check(request.Data.Items));
  }
}
