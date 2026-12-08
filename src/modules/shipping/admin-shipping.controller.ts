import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminDistrictRatesDto,
  AdminDistrictRatesResponseDto,
  AdminShippingMethodDto,
  AdminShippingMethodListResponseDto,
  AdminShippingMethodResponseDto,
  AdminShippingRateDto,
  AdminShippingRateListQueryDto,
  AdminShippingRatePageDto,
  AdminShippingRatePageResponseDto,
  AdminShippingRateResponseDto,
  DistrictRatesFormDto,
  ShippingMethodFormDto,
  ShippingRateFormDto,
} from './dto/admin-shipping.dto.js';
import { ShippingAdminService } from './shipping-admin.service.js';

const METHOD_ID = 'shippingMethodId';
const RATE_ID = 'shippingRateId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageShipping` permission.';

const RATE_RULES =
  'The method must exist. `districtId` null makes the default rate of the method; otherwise it must be a published district, and `cityId` (null for the whole district) a published city of it. A method has at most one rate per place. Customers get the most specific rate for their address: the city, else the district, else the default; without one, the method does not deliver there.';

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
    'The headers or the body are invalid, or the item breaks a rule. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const RATE_CONFLICT_DOCS = ApiConflictResponse({
  description: 'The method already has a rate for the place.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_SHIPPING)
@RequirePermission(Permission.ManageShipping)
@Controller('admin/shipping')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingAdminService) {}

  @Get('methods')
  @ResponseMessage('Shipping methods')
  @ApiOperation({
    summary: 'List shipping methods',
    description: `${ADMIN_NOTE} Every method, active or not, in display order.`,
  })
  @ApiOkResponse({ type: AdminShippingMethodListResponseDto })
  listMethods(): Promise<AdminShippingMethodDto[]> {
    return this.shipping.listMethods();
  }

  @Get('methods/:shippingMethodId')
  @ResponseMessage('Shipping method')
  @ApiOperation({ summary: 'Get a shipping method', description: ADMIN_NOTE })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @notFoundDocs('shipping method')
  getMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
  ): Promise<AdminShippingMethodDto> {
    return this.shipping.getMethod(shippingMethodId);
  }

  @Post('methods')
  @ResponseMessage('Shipping method created')
  @ApiOperation({
    summary: 'Create a shipping method',
    description: `${ADMIN_NOTE} A new method delivers nowhere until it has rates.`,
  })
  @ApiCreatedResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  createMethod(
    @Body() form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDto> {
    return this.shipping.createMethod(form);
  }

  @Put('methods/:shippingMethodId')
  @ResponseMessage('Shipping method saved')
  @ApiOperation({
    summary: 'Replace a shipping method',
    description: `${ADMIN_NOTE} Anything left out takes its default. Deactivate a method to stop offering it.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminShippingMethodResponseDto })
  @BAD_REQUEST_DOCS
  @notFoundDocs('shipping method')
  updateMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
    @Body() form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDto> {
    return this.shipping.updateMethod(shippingMethodId, form);
  }

  @Delete('methods/:shippingMethodId')
  @ResponseMessage('Shipping method deleted')
  @ApiOperation({
    summary: 'Delete a shipping method',
    description: `${ADMIN_NOTE} Deletes the method and all its rates.`,
  })
  @idParam(METHOD_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs('shipping method')
  async deleteMethod(
    @Param(METHOD_ID, ParsePositiveIntPipe) shippingMethodId: number,
  ): Promise<null> {
    await this.shipping.deleteMethod(shippingMethodId);
    return null;
  }

  @Get('rates')
  @ResponseMessage('Shipping rates')
  @ApiOperation({
    summary: 'List shipping rates',
    description: `${ADMIN_NOTE} A page of rates, by method and then place. Filter by method or district.`,
  })
  @ApiOkResponse({ type: AdminShippingRatePageResponseDto })
  listRates(
    @Query() query: AdminShippingRateListQueryDto,
  ): Promise<AdminShippingRatePageDto> {
    return this.shipping.listRates(query);
  }

  @Get('rates/:shippingRateId')
  @ResponseMessage('Shipping rate')
  @ApiOperation({ summary: 'Get a shipping rate', description: ADMIN_NOTE })
  @idParam(RATE_ID)
  @ApiOkResponse({ type: AdminShippingRateResponseDto })
  @notFoundDocs('shipping rate')
  getRate(
    @Param(RATE_ID, ParsePositiveIntPipe) shippingRateId: number,
  ): Promise<AdminShippingRateDto> {
    return this.shipping.getRate(shippingRateId);
  }

  @Post('rates')
  @ResponseMessage('Shipping rate created')
  @ApiOperation({
    summary: 'Create a shipping rate',
    description: `${ADMIN_NOTE} ${RATE_RULES}`,
  })
  @ApiCreatedResponse({ type: AdminShippingRateResponseDto })
  @BAD_REQUEST_DOCS
  @RATE_CONFLICT_DOCS
  createRate(@Body() form: ShippingRateFormDto): Promise<AdminShippingRateDto> {
    return this.shipping.createRate(form);
  }

  // Before `rates/:shippingRateId`, which would take `districts` as an id.
  @Put('rates/districts')
  @ResponseMessage('District rates saved')
  @ApiOperation({
    summary: 'Set one rate for many districts',
    description: `${ADMIN_NOTE} Creates or replaces the district rate (\`cityId\` null) of the method in every district sent; other districts and the default rate are untouched. Area rates keep applying before the district rate unless \`removeAreaRates\` is true. Nothing is saved when the method or any district is invalid. Repeating the request is safe.`,
  })
  @ApiOkResponse({ type: AdminDistrictRatesResponseDto })
  @BAD_REQUEST_DOCS
  setDistrictRates(
    @Body() form: DistrictRatesFormDto,
  ): Promise<AdminDistrictRatesDto> {
    return this.shipping.setDistrictRates(form);
  }

  @Put('rates/:shippingRateId')
  @ResponseMessage('Shipping rate saved')
  @ApiOperation({
    summary: 'Replace a shipping rate',
    description: `${ADMIN_NOTE} ${RATE_RULES}`,
  })
  @idParam(RATE_ID)
  @ApiOkResponse({ type: AdminShippingRateResponseDto })
  @BAD_REQUEST_DOCS
  @RATE_CONFLICT_DOCS
  @notFoundDocs('shipping rate')
  updateRate(
    @Param(RATE_ID, ParsePositiveIntPipe) shippingRateId: number,
    @Body() form: ShippingRateFormDto,
  ): Promise<AdminShippingRateDto> {
    return this.shipping.updateRate(shippingRateId, form);
  }

  @Delete('rates/:shippingRateId')
  @ResponseMessage('Shipping rate deleted')
  @ApiOperation({ summary: 'Delete a shipping rate', description: ADMIN_NOTE })
  @idParam(RATE_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs('shipping rate')
  async deleteRate(
    @Param(RATE_ID, ParsePositiveIntPipe) shippingRateId: number,
  ): Promise<null> {
    await this.shipping.deleteRate(shippingRateId);
    return null;
  }
}
