import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import {
  AdminEmptyResponseDto,
  ApiErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import { AdminPageQueryDto } from '../../common/dto/admin-page-query.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { ProductQueryDto } from '../product-management/dto/product.dto.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  CreateWidgetZoneDto,
  MoveProductDto,
  ProductIdsDto,
  ReplaceProductsDto,
  UpdateWidgetZoneDto,
  WidgetZoneCandidatePageDto,
  WidgetZoneCandidatePageResponseDto,
  WidgetZoneContentDto,
  WidgetZoneContentResponseDto,
  WidgetZoneDto,
  WidgetZoneListQueryDto,
  WidgetZoneListResponseDto,
  WidgetZonePageDto,
  WidgetZonePageResponseDto,
  WidgetZoneProductPageDto,
  WidgetZoneProductPageResponseDto,
  WidgetZoneResponseDto,
  WidgetZoneStatusDto,
  ZoneOrderDto,
} from './dto/widget-zone.dto.js';
import { WidgetZoneAdminService } from './widget-zone-admin.service.js';

const ZONE_ID = 'zoneId';
const PRODUCT_ID = 'productId';

const NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageContent` permission.';

const idParam = (name: string) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1,
  });

const docs = (description: string) => ({
  description,
  type: ApiErrorResponseDto,
});
const BAD_REQUEST = ApiBadRequestResponse(
  docs('Invalid headers, parameters or body. `errors` lists every problem.'),
);
const ZONE_NOT_FOUND = ApiNotFoundResponse(docs('`WIDGET_ZONE_NOT_FOUND`.'));

@ApiTags(API_TAGS.ADMIN_WIDGET_ZONES)
@RequirePermission(Permission.ManageContent)
@Controller('admin/widget-zones')
export class AdminWidgetZonesController {
  constructor(private readonly zones: WidgetZoneAdminService) {}

  @Post()
  @ResponseMessage('Widget zone created')
  @ApiOperation({
    summary: 'Create a widget zone',
    description: `${NOTE} Names and system names are unique (names ignoring case).`,
  })
  @ApiCreatedResponse({ type: WidgetZoneResponseDto })
  @BAD_REQUEST
  @ApiConflictResponse(
    docs(
      '`WIDGET_ZONE_NAME_IN_USE`, `WIDGET_ZONE_KEY_IN_USE` or `WIDGET_ZONE_LIMIT`.',
    ),
  )
  create(@Body() form: CreateWidgetZoneDto): Promise<WidgetZoneDto> {
    return this.zones.create(form);
  }

  @Get()
  @ResponseMessage('Widget zones')
  @ApiOperation({
    summary: 'List widget zones',
    description: `${NOTE} In display order unless sorted otherwise.`,
  })
  @ApiOkResponse({ type: WidgetZonePageResponseDto })
  @BAD_REQUEST
  list(@Query() query: WidgetZoneListQueryDto): Promise<WidgetZonePageDto> {
    return this.zones.list(query);
  }

  // Fixed paths come before `:zoneId` so they are not read as an id.
  @Put('order')
  @ResponseMessage('Widget zones reordered')
  @ApiOperation({
    summary: 'Reorder the widget zones',
    description: `${NOTE} \`zoneIds\` must list every zone once; the zones are returned in the new order.`,
  })
  @ApiOkResponse({ type: WidgetZoneListResponseDto })
  @BAD_REQUEST
  reorderZones(@Body() form: ZoneOrderDto): Promise<WidgetZoneDto[]> {
    return this.zones.reorderZones(form.zoneIds);
  }

  @Get(':zoneId')
  @ResponseMessage('Widget zone')
  @ApiOperation({ summary: 'Get a widget zone', description: NOTE })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  get(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
  ): Promise<WidgetZoneDto> {
    return this.zones.get(zoneId);
  }

  @Patch(':zoneId')
  @ResponseMessage('Widget zone updated')
  @ApiOperation({
    summary: 'Update a widget zone',
    description: `${NOTE} Send only what changes; \`null\` clears the description and the dates.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  @ApiConflictResponse(
    docs('`WIDGET_ZONE_NAME_IN_USE` or `WIDGET_ZONE_KEY_IN_USE`.'),
  )
  update(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: UpdateWidgetZoneDto,
  ): Promise<WidgetZoneDto> {
    return this.zones.update(zoneId, form);
  }

  @Patch(':zoneId/status')
  @ResponseMessage('Widget zone status changed')
  @ApiOperation({
    summary: 'Activate or deactivate a widget zone',
    description: `${NOTE} An inactive zone keeps its products and is not shown to customers.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  setStatus(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: WidgetZoneStatusDto,
  ): Promise<WidgetZoneDto> {
    return this.zones.setStatus(zoneId, form.isActive);
  }

  @Delete(':zoneId')
  @ResponseMessage('Widget zone deleted')
  @ApiOperation({
    summary: 'Delete a widget zone',
    description: `${NOTE} Its product list goes with it; the products stay.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  async delete(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
  ): Promise<null> {
    await this.zones.delete(zoneId);
    return null;
  }

  @Get(':zoneId/products')
  @ResponseMessage('Widget zone products')
  @ApiOperation({
    summary: "List a zone's products",
    description: `${NOTE} In display order. Deleted products are left out; products that are not \`ACTIVE\` are listed with \`isAvailable: false\`.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneProductPageResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  products(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Query() query: AdminPageQueryDto,
  ): Promise<WidgetZoneProductPageDto> {
    return this.zones.listProducts(zoneId, query);
  }

  @Post(':zoneId/products')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Products added to the widget zone')
  @ApiOperation({
    summary: 'Assign products to a zone',
    description: `${NOTE} Adds them at the end, in the order given. Nothing is added if any product is unknown, deleted or already in the zone. Returns the zone with all its products.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ApiNotFoundResponse(
    docs('`WIDGET_ZONE_NOT_FOUND` or `WIDGET_ZONE_PRODUCT_NOT_FOUND`.'),
  )
  @ApiConflictResponse(
    docs('`WIDGET_ZONE_PRODUCT_ALREADY_ASSIGNED` or `WIDGET_ZONE_FULL`.'),
  )
  addProducts(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: ProductIdsDto,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.addProducts(zoneId, form.productIds);
  }

  @Put(':zoneId/products')
  @ResponseMessage('Widget zone products replaced')
  @ApiOperation({
    summary: "Replace a zone's products",
    description: `${NOTE} The zone holds exactly \`productIds\`, in that order; an empty list empties it. Returns the zone with all its products.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ApiNotFoundResponse(
    docs('`WIDGET_ZONE_NOT_FOUND` or `WIDGET_ZONE_PRODUCT_NOT_FOUND`.'),
  )
  replaceProducts(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: ReplaceProductsDto,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.replaceProducts(zoneId, form.productIds);
  }

  @Delete(':zoneId/products')
  @ResponseMessage('Products removed from the widget zone')
  @ApiOperation({
    summary: 'Remove products from a zone',
    description: `${NOTE} The ids go in the body. Nothing is removed if any is not in the zone. The rest close up. Returns the zone with its remaining products.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ApiNotFoundResponse(
    docs('`WIDGET_ZONE_NOT_FOUND` or `WIDGET_ZONE_PRODUCT_NOT_ASSIGNED`.'),
  )
  removeProducts(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: ProductIdsDto,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.removeProducts(zoneId, form.productIds);
  }

  @Put(':zoneId/products/order')
  @ResponseMessage('Widget zone products reordered')
  @ApiOperation({
    summary: "Reorder a zone's products",
    description: `${NOTE} \`productIds\` must be exactly the products the zone holds, in the new order.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  reorderProducts(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Body() form: ReplaceProductsDto,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.reorderProducts(zoneId, form.productIds);
  }

  @Get(':zoneId/product-candidates')
  @ResponseMessage('Products to assign')
  @ApiOperation({
    summary: 'Search products to assign',
    description: `${NOTE} The same search and filters as \`GET /admin/catalog/products\`, each product marked with \`assigned\`.`,
  })
  @idParam(ZONE_ID)
  @ApiOkResponse({ type: WidgetZoneCandidatePageResponseDto })
  @BAD_REQUEST
  @ZONE_NOT_FOUND
  candidates(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Query() query: ProductQueryDto,
  ): Promise<WidgetZoneCandidatePageDto> {
    return this.zones.candidates(zoneId, query);
  }

  @Delete(':zoneId/products/:productId')
  @ResponseMessage('Product removed from the widget zone')
  @ApiOperation({
    summary: 'Remove one product from a zone',
    description: NOTE,
  })
  @idParam(ZONE_ID)
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ApiNotFoundResponse(
    docs('`WIDGET_ZONE_NOT_FOUND` or `WIDGET_ZONE_PRODUCT_NOT_ASSIGNED`.'),
  )
  removeProduct(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.removeProducts(zoneId, [productId]);
  }

  @Patch(':zoneId/products/:productId/position')
  @ResponseMessage('Product moved')
  @ApiOperation({
    summary: 'Move one product within a zone',
    description: `${NOTE} The product goes to \`position\` (from 0); the others shift. A position past the end puts it last.`,
  })
  @idParam(ZONE_ID)
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: WidgetZoneContentResponseDto })
  @BAD_REQUEST
  @ApiNotFoundResponse(
    docs('`WIDGET_ZONE_NOT_FOUND` or `WIDGET_ZONE_PRODUCT_NOT_ASSIGNED`.'),
  )
  moveProduct(
    @Param(ZONE_ID, ParsePositiveIntPipe) zoneId: number,
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: MoveProductDto,
  ): Promise<WidgetZoneContentDto> {
    return this.zones.moveProduct(zoneId, productId, form.position);
  }
}
