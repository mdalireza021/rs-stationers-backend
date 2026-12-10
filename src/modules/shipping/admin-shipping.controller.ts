import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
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
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminShippingDistrictDto,
  AdminShippingDistrictListQueryDto,
  AdminShippingDistrictListResponseDto,
  AdminShippingMethodDetailsDto,
  AdminShippingMethodDto,
  AdminShippingMethodListQueryDto,
  AdminShippingMethodListResponseDto,
  AdminShippingMethodResponseDto,
  AdminShippingPriceDto,
  AdminShippingPriceListResponseDto,
  AssignDistrictsFormDto,
  ShippingChargeFormDto,
  ShippingMethodCreateDto,
  ShippingMethodFormDto,
  ShippingStatusFormDto,
} from './dto/admin-shipping.dto.js';
import { ShippingAdminService } from './shipping-admin.service.js';

const METHOD_ID = 'shippingMethodId';
const DISTRICT_ID = 'districtId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageShipping` permission.';

const idParam = (name: string) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1,
  });

const notFoundDocs = (what: string) =>
  ApiNotFoundResponse({
    description: `There is no such ${what}.`,
    type: ApiErrorResponseDto,
  });

const BAD_REQUEST_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const conflictDocs = (description: string) =>
  ApiConflictResponse({ description, type: ApiErrorResponseDto });

const NAME_CONFLICT_DOCS = conflictDocs(
  '`SHIPPING_METHOD_NAME_IN_USE`, or `SHIPPING_METHOD_ARCHIVED`.',
);

@ApiTags(API_TAGS.ADMIN_SHIPPING)
@RequirePermission(Permission.ManageShipping)
@Controller('admin/shipping')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingAdminService) {}

  @Get('methods')
  @ResponseMessage('Shipping methods')
  @ApiOperation({
    summary: 'List shipping methods',
    description: `${ADMIN_NOTE} In display order. Archived methods only with \`includeArchived=true\`.`,
  })
  @ApiOkResponse({ type: AdminShippingMethodListResponseDto })
  listMethods(
    @Query() query: AdminShippingMethodListQueryDto,
  ): Promise<AdminShippingMethodDto[]> {
    return this.shipping.listMethods(query.includeArchived === 'true');
  }

  @Get('methods/:shippingMethodId')
  @ResponseMessage('Shipping method')
  @ApiOperation({ summary: 'Get a shipping method', description: ADMIN_NOTE })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @notFoundDocs('shipping method')
  getMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.getMethod(shippingMethodId);
  }

  @Post('methods')
  @ResponseMessage('Shipping method created')
  @ApiOperation({
    summary: 'Create a shipping method',
    description: `${ADMIN_NOTE} A new method delivers nowhere until districts are assigned to it.`,
  })
  @ApiCreatedResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @NAME_CONFLICT_DOCS
  createMethod(
    @Body() form: ShippingMethodCreateDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.createMethod(form, admin.customerId);
  }

  @Put('methods/:shippingMethodId')
  @ResponseMessage('Shipping method saved')
  @ApiOperation({
    summary: 'Replace a shipping method',
    description: `${ADMIN_NOTE} Name, description, display order and active flag; anything left out takes its default. The charge has its own route.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @NAME_CONFLICT_DOCS
  @notFoundDocs('shipping method')
  updateMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
    @Body() form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.updateMethod(shippingMethodId, form);
  }

  @Patch('methods/:shippingMethodId/status')
  @ResponseMessage('Shipping method saved')
  @ApiOperation({
    summary: 'Activate or deactivate a shipping method',
    description: `${ADMIN_NOTE} While inactive, customers in its districts cannot check out.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @conflictDocs('`SHIPPING_METHOD_ARCHIVED`.')
  @notFoundDocs('shipping method')
  setStatus(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
    @Body() form: ShippingStatusFormDto,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.setActive(shippingMethodId, form.active);
  }

  @Put('methods/:shippingMethodId/charge')
  @ResponseMessage('Shipping charge saved')
  @ApiOperation({
    summary: 'Change the shipping charge',
    description: `${ADMIN_NOTE} Keeps the previous charge in the price history and raises \`priceVersion\`; the same charge changes nothing. Placed orders keep their charge.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @conflictDocs(
    '`SHIPPING_PRICE_CHANGED` (`expectedPriceVersion` is old), or `SHIPPING_METHOD_ARCHIVED`.',
  )
  @notFoundDocs('shipping method')
  setCharge(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
    @Body() form: ShippingChargeFormDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.setCharge(shippingMethodId, form, admin.customerId);
  }

  @Get('methods/:shippingMethodId/price-history')
  @ResponseMessage('Price history')
  @ApiOperation({
    summary: 'Price history of a shipping method',
    description: `${ADMIN_NOTE} Newest first.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingPriceListResponseDto })
  @notFoundDocs('shipping method')
  priceHistory(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
  ): Promise<AdminShippingPriceDto[]> {
    return this.shipping.priceHistory(shippingMethodId);
  }

  @Delete('methods/:shippingMethodId')
  @ResponseMessage('Shipping method archived')
  @ApiOperation({
    summary: 'Archive a shipping method',
    description: `${ADMIN_NOTE} For good: it is never offered again and cannot change. Its districts must be removed or moved first. Orders and price history are kept.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @conflictDocs('`SHIPPING_METHOD_IN_USE`: it still has districts.')
  @notFoundDocs('shipping method')
  async archiveMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
  ): Promise<null> {
    await this.shipping.archive(shippingMethodId);
    return null;
  }

  @Put('methods/:shippingMethodId/districts')
  @ResponseMessage('Districts assigned')
  @ApiOperation({
    summary: 'Assign districts to a shipping method',
    description: `${ADMIN_NOTE} Adds these districts to the method; one already on another method moves here. The method's other districts stay. Nothing is saved when a district is unknown. Safe to repeat.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @conflictDocs('`SHIPPING_METHOD_ARCHIVED`.')
  @notFoundDocs('shipping method')
  assignDistricts(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
    @Body() form: AssignDistrictsFormDto,
  ): Promise<AdminShippingMethodDetailsDto> {
    return this.shipping.assignDistricts(shippingMethodId, form.districtIds);
  }

  @Get('districts')
  @ResponseMessage('Districts')
  @ApiOperation({
    summary: 'Districts and their shipping method',
    description: `${ADMIN_NOTE} Every district, published or not. Filter by method, or \`unmapped=true\`.`,
  })
  @ApiOkResponse({ type: AdminShippingDistrictListResponseDto })
  listDistricts(
    @Query() query: AdminShippingDistrictListQueryDto,
  ): Promise<AdminShippingDistrictDto[]> {
    return this.shipping.listDistricts(query);
  }

  @Delete('districts/:districtId')
  @ResponseMessage('District mapping removed')
  @ApiOperation({
    summary: "Remove a district's shipping method",
    description: `${ADMIN_NOTE} Customers in the district cannot check out until it has one again.`,
  })
  @idParam(DISTRICT_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs('mapping')
  async removeDistrict(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
  ): Promise<null> {
    await this.shipping.removeDistrict(districtId);
    return null;
  }
}
