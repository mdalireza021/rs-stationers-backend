import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { AdminPageQueryDto } from '../../common/dto/admin-page-query.dto.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  conflictDocs,
  idParam,
  notFoundDocs,
} from '../attributes/admin-docs.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdjustmentsFormDto,
  InventoryPageDto,
  InventoryPageResponseDto,
  InventoryQueryDto,
  MovementPageDto,
  MovementPageResponseDto,
  StockDto,
  StockFilterQueryDto,
  StockListResponseDto,
  StockResponseDto,
  StockSettingsFormDto,
} from './dto/inventory.dto.js';
import { InventoryService } from './inventory.service.js';

const VARIANT_ID = 'variantId';
const NO_VARIANT = '`VARIANT_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_INVENTORY)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/inventory')
export class AdminInventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @ResponseMessage('Inventory')
  @ApiOperation({ summary: 'Stock of variants', description: ADMIN_NOTE })
  @ApiOkResponse({ type: InventoryPageResponseDto })
  @badRequestDocs
  list(@Query() query: InventoryQueryDto): Promise<InventoryPageDto> {
    return this.inventory.list(query);
  }

  // Before `:variantId`, which would otherwise take the path.
  @Get('low-stock')
  @ResponseMessage('Low stock')
  @ApiOperation({
    summary: 'Low-stock report',
    description: `${ADMIN_NOTE} Active variants that are low, out or on backorder, lowest available first.`,
  })
  @ApiOkResponse({ type: InventoryPageResponseDto })
  @badRequestDocs
  lowStock(@Query() query: StockFilterQueryDto): Promise<InventoryPageDto> {
    return this.inventory.lowStock(query);
  }

  @Post('adjustments')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Stock adjusted')
  @ApiOperation({
    summary: 'Adjust stock',
    description: `${ADMIN_NOTE} All items or none. A repeated \`requestId\` changes nothing.`,
  })
  @ApiOkResponse({ type: StockListResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  @conflictDocs('`INSUFFICIENT_STOCK` or `REQUEST_ID_CONFLICT`.')
  adjust(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: AdjustmentsFormDto,
  ): Promise<StockDto[]> {
    return this.inventory.adjust(form, admin.customerId);
  }

  @Get(':variantId')
  @ResponseMessage('Stock')
  @ApiOperation({ summary: 'Stock of a variant', description: ADMIN_NOTE })
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: StockResponseDto })
  @notFoundDocs(NO_VARIANT)
  get(
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<StockDto> {
    return this.inventory.get(variantId);
  }

  @Put(':variantId/settings')
  @ResponseMessage('Stock settings saved')
  @ApiOperation({
    summary: 'Safety stock, low-stock threshold and backorder',
    description: `${ADMIN_NOTE} Replaces them all; omitted fields take their defaults.`,
  })
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: StockResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  saveSettings(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Body() form: StockSettingsFormDto,
  ): Promise<StockDto> {
    return this.inventory.saveSettings(variantId, form, admin.customerId);
  }

  @Get(':variantId/movements')
  @ResponseMessage('Stock movements')
  @ApiOperation({
    summary: 'Stock history of a variant',
    description: `${ADMIN_NOTE} Newest first.`,
  })
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: MovementPageResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  movements(
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Query() query: AdminPageQueryDto,
  ): Promise<MovementPageDto> {
    return this.inventory.movements(
      variantId,
      query.pageNumber,
      query.pageSize,
    );
  }
}
