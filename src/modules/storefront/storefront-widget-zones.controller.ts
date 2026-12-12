import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam } from '@nestjs/swagger';
import { StorefrontPageQueryDto } from './dto/query.dto.js';
import {
  StorefrontWidgetZoneListResponseDto,
  StorefrontWidgetZoneProductsResponseDto,
} from './dto/widget-zone.dto.js';
import {
  badQueryDocs,
  notFound,
  OPEN_TO_ALL,
  respond,
  StorefrontController,
} from './storefront-docs.js';
import { StorefrontWidgetZonesService } from './storefront-widget-zones.service.js';

/** Same for every caller, so a phone or the CDN may reuse it for a minute. */
const PUBLIC_CACHE = 'public, max-age=60, stale-while-revalidate=300';

@StorefrontController()
@Controller('storefront/widget-zones')
export class StorefrontWidgetZonesController {
  constructor(private readonly zones: StorefrontWidgetZonesService) {}

  @Get()
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary: 'Widget zones',
    description: `${OPEN_TO_ALL} The zones that are switched on and inside their dates, in display order. Cacheable for 60 seconds.`,
  })
  @ApiOkResponse({ type: StorefrontWidgetZoneListResponseDto })
  @badQueryDocs
  async list() {
    return respond(await this.zones.list());
  }

  @Get(':systemName/products')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary: 'Products of a widget zone',
    description: `${OPEN_TO_ALL} The zone's products that customers can buy, in the order the shop owner chose. Cacheable for 60 seconds.`,
  })
  @ApiParam({ name: 'systemName', example: 'featured-products' })
  @ApiOkResponse({ type: StorefrontWidgetZoneProductsResponseDto })
  @badQueryDocs
  @notFound(
    '`WIDGET_ZONE_NOT_FOUND`: no such zone, or it is off or outside its dates.',
  )
  async products(
    @Param('systemName') systemName: string,
    @Query() query: StorefrontPageQueryDto,
  ) {
    return respond(await this.zones.listProducts(systemName, query));
  }
}
