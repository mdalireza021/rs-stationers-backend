import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { AdminEmptyResponseDto } from '../../common/dto/api-response.dto.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  conflictDocs,
  idParam,
  notFoundDocs,
} from '../attributes/admin-docs.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { AdminPricingService } from './admin-pricing.service.js';
import {
  BulkPricesFormDto,
  PriceFormDto,
  VariantPriceDto,
  VariantPriceListResponseDto,
  VariantPriceResponseDto,
} from './dto/price.dto.js';

const PRODUCT_ID = 'productId';
const VARIANT_ID = 'variantId';
const NO_VARIANT = '`PRODUCT_NOT_FOUND` or `VARIANT_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_VARIANT_PRICES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products/:productId')
export class AdminPricingController {
  constructor(private readonly pricing: AdminPricingService) {}

  @Get('prices')
  @ResponseMessage('Variant prices')
  @ApiOperation({
    summary: 'Prices of every variant',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantPriceListResponseDto })
  @notFoundDocs('`PRODUCT_NOT_FOUND`.')
  list(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<VariantPriceDto[]> {
    return this.pricing.list(productId);
  }

  @Put('prices')
  @ResponseMessage('Prices saved')
  @ApiOperation({
    summary: 'Set the prices of many variants',
    description: `${ADMIN_NOTE} All of them or none. Variants not listed keep their price.`,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantPriceListResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  setMany(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: BulkPricesFormDto,
  ): Promise<VariantPriceDto[]> {
    return this.pricing.setMany(productId, form.prices);
  }

  @Get('variants/:variantId/price')
  @ResponseMessage('Variant price')
  @ApiOperation({ summary: 'Price of a variant', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantPriceResponseDto })
  @notFoundDocs(NO_VARIANT)
  get(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<VariantPriceDto> {
    return this.pricing.get(productId, variantId);
  }

  @Put('variants/:variantId/price')
  @ResponseMessage('Price saved')
  @ApiOperation({
    summary: 'Set the price of a variant',
    description: `${ADMIN_NOTE} Replaces the price; omitted optional fields are cleared.`,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantPriceResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  set(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Body() form: PriceFormDto,
  ): Promise<VariantPriceDto> {
    return this.pricing.set(productId, variantId, form);
  }

  @Delete('variants/:variantId/price')
  @ResponseMessage('Price removed')
  @ApiOperation({
    summary: 'Remove the price of a variant',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(
    '`PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND` or `PRICE_NOT_FOUND`.',
  )
  @conflictDocs('`VARIANT_NOT_SELLABLE`.')
  async delete(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<null> {
    await this.pricing.delete(productId, variantId);
    return null;
  }
}
