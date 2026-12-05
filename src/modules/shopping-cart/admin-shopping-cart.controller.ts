import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { AdminCartViewService } from './admin-cart-view.service.js';
import {
  AdminCartListQueryDto,
  AdminCartOwnerPageDto,
  AdminCartOwnerPageResponseDto,
} from './dto/admin-shopping-cart.dto.js';
import { MAX_OWNER_LINES } from './shopping-cart.repository.js';

@ApiTags(API_TAGS.ADMIN_CURRENT_CARTS)
@RequirePermission(Permission.ManageCurrentCarts)
@Controller('admin/shopping-carts')
export class AdminShoppingCartController {
  constructor(private readonly carts: AdminCartViewService) {}

  @Get()
  @ResponseMessage('Shopping carts')
  @ApiOperation({
    summary: 'List current shopping carts or wishlists',
    description: `Requires the \`deviceId\` header and the \`Token\` of a customer with the \`ManageCurrentCarts\` permission. One entry per customer or guest, most recently changed first, with the ${MAX_OWNER_LINES} lines changed last, priced at today's prices before discounts. Guests' device ids are shortened. Guest lists expire 30 days after their last change.`,
  })
  @ApiOkResponse({ type: AdminCartOwnerPageResponseDto })
  @ApiBadRequestResponse({
    description: 'The headers or the query are invalid.',
    type: ApiErrorResponseDto,
  })
  list(@Query() query: AdminCartListQueryDto): Promise<AdminCartOwnerPageDto> {
    return this.carts.list(query);
  }
}
