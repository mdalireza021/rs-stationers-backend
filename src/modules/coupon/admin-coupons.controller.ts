import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { CouponAdminService } from './coupon-admin.service.js';
import {
  CouponDetailsDto,
  CouponListQueryDto,
  CouponPageDto,
  CouponPageResponseDto,
  CouponResponseDto,
  CouponStatisticsDto,
  CouponStatisticsResponseDto,
  CouponStatusDto,
  CreateCouponDto,
  RedemptionListQueryDto,
  RedemptionPageDto,
  RedemptionPageResponseDto,
  UpdateCouponDto,
} from './dto/admin-coupon.dto.js';

const NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageCoupons` permission.';

const docs = (description: string) => ({
  description,
  type: ApiErrorResponseDto,
});
const BAD_REQUEST = docs('The headers, body or query are invalid.');
const NOT_FOUND = docs('`COUPON_NOT_FOUND`.');
const INVALID = docs(
  '`COUPON_INVALID` (`errors` lists every broken rule) or `COUPON_EXPIRED`.',
);

@ApiTags(API_TAGS.ADMIN_COUPONS)
@RequirePermission(Permission.ManageCoupons)
@Controller('admin/coupons')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponAdminService) {}

  @Post()
  @ResponseMessage('Coupon created')
  @ApiOperation({ summary: 'Create a coupon', description: NOTE })
  @ApiCreatedResponse({ type: CouponResponseDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiConflictResponse(docs('`COUPON_CODE_IN_USE`.'))
  @ApiUnprocessableEntityResponse(INVALID)
  create(
    @Body() form: CreateCouponDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<CouponDetailsDto> {
    return this.coupons.create(form, admin.customerId);
  }

  @Get()
  @ResponseMessage('Coupons')
  @ApiOperation({
    summary: 'List coupons',
    description: `${NOTE} Newest first unless sorted otherwise.`,
  })
  @ApiOkResponse({ type: CouponPageResponseDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  list(@Query() query: CouponListQueryDto): Promise<CouponPageDto> {
    return this.coupons.list(query);
  }

  @Get(':id')
  @ResponseMessage('Coupon')
  @ApiOperation({ summary: 'Get a coupon', description: NOTE })
  @ApiOkResponse({ type: CouponResponseDto })
  @ApiNotFoundResponse(NOT_FOUND)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<CouponDetailsDto> {
    return this.coupons.get(id);
  }

  @Get(':id/redemptions')
  @ResponseMessage('Coupon redemptions')
  @ApiOperation({
    summary: "List a coupon's redemptions",
    description: `${NOTE} Newest first.`,
  })
  @ApiOkResponse({ type: RedemptionPageResponseDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiNotFoundResponse(NOT_FOUND)
  redemptions(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: RedemptionListQueryDto,
  ): Promise<RedemptionPageDto> {
    return this.coupons.redemptions(id, query);
  }

  @Get(':id/statistics')
  @ResponseMessage('Coupon statistics')
  @ApiOperation({ summary: "Get a coupon's use", description: NOTE })
  @ApiOkResponse({ type: CouponStatisticsResponseDto })
  @ApiNotFoundResponse(NOT_FOUND)
  statistics(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CouponStatisticsDto> {
    return this.coupons.statistics(id);
  }

  @Patch(':id')
  @ResponseMessage('Coupon updated')
  @ApiOperation({
    summary: 'Update a coupon',
    description: `${NOTE} Send only what changes. A used coupon keeps its code and discount type.`,
  })
  @ApiOkResponse({ type: CouponResponseDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse(
    docs('`COUPON_CODE_IN_USE`, `COUPON_ARCHIVED` or `COUPON_FIELD_LOCKED`.'),
  )
  @ApiUnprocessableEntityResponse(INVALID)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() form: UpdateCouponDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<CouponDetailsDto> {
    return this.coupons.update(id, form, admin.customerId);
  }

  @Patch(':id/status')
  @ResponseMessage('Coupon status changed')
  @ApiOperation({
    summary: 'Activate or deactivate a coupon',
    description: NOTE,
  })
  @ApiOkResponse({ type: CouponResponseDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse(docs('`COUPON_ARCHIVED`.'))
  @ApiUnprocessableEntityResponse(docs('`COUPON_EXPIRED`.'))
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() form: CouponStatusDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<CouponDetailsDto> {
    return this.coupons.setStatus(id, form, admin.customerId);
  }

  @Delete(':id')
  @ResponseMessage('Coupon archived')
  @ApiOperation({
    summary: 'Archive a coupon',
    description: `${NOTE} It can no longer be used; its history stays, and its code is not free again.`,
  })
  @ApiOkResponse({ type: CouponResponseDto })
  @ApiNotFoundResponse(NOT_FOUND)
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<CouponDetailsDto> {
    return this.coupons.archive(id, admin.customerId);
  }
}
