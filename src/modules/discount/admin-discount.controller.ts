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
import { DiscountAdminService } from './discount-admin.service.js';
import {
  AdminDiscountDto,
  AdminDiscountListQueryDto,
  AdminDiscountPageDto,
  AdminDiscountPageResponseDto,
  AdminDiscountResponseDto,
  AdminDiscountUsagePageDto,
  AdminDiscountUsagePageResponseDto,
  AdminPageQueryDto,
  DiscountFormDto,
} from './dto/admin-discount.dto.js';

const DISCOUNT_ID = 'discountId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageDiscounts` permission.';

const RULES =
  'A percentage needs `discountPercentage` above 0 (and may have `maximumDiscountAmount`), a fixed discount `discountAmount` above 0. `startDate` must not be after `endDate`. `couponCode` is required exactly when `requiresCouponCode` is true. A product discount needs its own target list (`productIds` for `AssignedToSkus`, `categoryIds` for `AssignedToCategories`, `manufacturerIds` for `AssignedToManufacturers`), naming products, categories or brands that exist, and no other list or `minimumSubTotal`; the other types have no target list. `customerRoles` must be known roles.';

const ID_PARAM = ApiParam({
  name: DISCOUNT_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 2,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such discount.',
  type: ApiErrorResponseDto,
});

const BAD_REQUEST_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, or the discount breaks a rule. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const CONFLICT_DOCS = ApiConflictResponse({
  description: 'Another discount has the coupon code.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_DISCOUNTS)
@RequirePermission(Permission.ManageDiscounts)
@Controller('admin/discounts')
export class AdminDiscountController {
  constructor(private readonly discounts: DiscountAdminService) {}

  @Get()
  @ResponseMessage('Discounts')
  @ApiOperation({
    summary: 'List discounts',
    description: `${ADMIN_NOTE} A page of discounts, newest first, with how often each was used. Filter by type, active or not, and part of the name or coupon code.`,
  })
  @ApiOkResponse({ type: AdminDiscountPageResponseDto })
  list(
    @Query() query: AdminDiscountListQueryDto,
  ): Promise<AdminDiscountPageDto> {
    return this.discounts.list(query);
  }

  @Get(':discountId')
  @ResponseMessage('Discount')
  @ApiOperation({ summary: 'Get a discount', description: ADMIN_NOTE })
  @ID_PARAM
  @ApiOkResponse({ type: AdminDiscountResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(DISCOUNT_ID, ParsePositiveIntPipe) discountId: number,
  ): Promise<AdminDiscountDto> {
    return this.discounts.get(discountId);
  }

  @Post()
  @ResponseMessage('Discount created')
  @ApiOperation({
    summary: 'Create a discount',
    description: `${ADMIN_NOTE} ${RULES}`,
  })
  @ApiCreatedResponse({ type: AdminDiscountResponseDto })
  @BAD_REQUEST_DOCS
  @CONFLICT_DOCS
  create(@Body() form: DiscountFormDto): Promise<AdminDiscountDto> {
    return this.discounts.create(form);
  }

  @Put(':discountId')
  @ResponseMessage('Discount saved')
  @ApiOperation({
    summary: 'Replace a discount',
    description: `${ADMIN_NOTE} Anything left out takes its default; the usage count and history stay. ${RULES}`,
  })
  @ID_PARAM
  @ApiOkResponse({ type: AdminDiscountResponseDto })
  @BAD_REQUEST_DOCS
  @CONFLICT_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(DISCOUNT_ID, ParsePositiveIntPipe) discountId: number,
    @Body() form: DiscountFormDto,
  ): Promise<AdminDiscountDto> {
    return this.discounts.update(discountId, form);
  }

  @Delete(':discountId')
  @ResponseMessage('Discount deleted')
  @ApiOperation({
    summary: 'Delete a discount',
    description: `${ADMIN_NOTE} Orders keep its name and amount and its usage history stays. To stop it for a while, set \`active\` to false instead.`,
  })
  @ID_PARAM
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @NOT_FOUND_DOCS
  async delete(
    @Param(DISCOUNT_ID, ParsePositiveIntPipe) discountId: number,
  ): Promise<null> {
    await this.discounts.delete(discountId);
    return null;
  }

  @Get(':discountId/usage')
  @ResponseMessage('Discount usage')
  @ApiOperation({
    summary: "List a discount's usage",
    description: `${ADMIN_NOTE} The orders that used the discount, newest first, with what it took off each. Cancelling an order removes its use.`,
  })
  @ID_PARAM
  @ApiOkResponse({ type: AdminDiscountUsagePageResponseDto })
  @NOT_FOUND_DOCS
  usage(
    @Param(DISCOUNT_ID, ParsePositiveIntPipe) discountId: number,
    @Query() query: AdminPageQueryDto,
  ): Promise<AdminDiscountUsagePageDto> {
    return this.discounts.usage(discountId, query);
  }
}
