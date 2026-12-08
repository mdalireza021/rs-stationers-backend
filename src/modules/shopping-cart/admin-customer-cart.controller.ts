import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { AdminCartViewService } from './admin-cart-view.service.js';
import {
  AdminCartOwnerDto,
  AdminCartOwnerResponseDto,
} from './dto/admin-shopping-cart.dto.js';
import { ShoppingCartType } from './shopping-cart-type.js';

const CUSTOMER_ID = 'customerId';
const NOTE =
  "Requires the `deviceId` header and the `Token` of a customer with the `ManageCustomers` permission. Priced at today's prices, before discounts.";

/**
 * A customer's cart and wishlist on the customer admin, as nopCommerce's
 * customer tabs. Here rather than in the customer module, which the cart
 * module builds on.
 */
@ApiTags(API_TAGS.ADMIN_CUSTOMERS)
@RequirePermission(Permission.ManageCustomers)
@Controller('admin/customers/:customerId')
@ApiParam({
  name: CUSTOMER_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
})
@ApiNotFoundResponse({
  description: 'There is no such customer.',
  type: ApiErrorResponseDto,
})
export class AdminCustomerCartController {
  constructor(private readonly carts: AdminCartViewService) {}

  @Get('cart')
  @ResponseMessage('Shopping cart')
  @ApiOperation({
    summary: "Get a customer's shopping cart",
    description: NOTE,
  })
  @ApiOkResponse({ type: AdminCartOwnerResponseDto })
  cart(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCartOwnerDto> {
    return this.carts.forCustomer(customerId, ShoppingCartType.ShoppingCart);
  }

  @Get('wishlist')
  @ResponseMessage('Wishlist')
  @ApiOperation({ summary: "Get a customer's wishlist", description: NOTE })
  @ApiOkResponse({ type: AdminCartOwnerResponseDto })
  wishlist(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCartOwnerDto> {
    return this.carts.forCustomer(customerId, ShoppingCartType.Wishlist);
  }
}
