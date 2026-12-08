import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CartOwnerService } from '../shopping-cart/cart-owner.service.js';
import { CartResponseDto } from '../shopping-cart/dto/cart.dto.js';
import { WishlistService } from './wishlist.service.js';

/**
 * The cart route that saves a line for later. It lives with the wishlist,
 * which already uses the cart; the other way round would be a cycle.
 */
@ApiTags(API_TAGS.SHOPPING_CART)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('shoppingcart')
export class CartToWishlistController {
  constructor(
    private readonly wishlistService: WishlistService,
    private readonly owners: CartOwnerService,
  ) {}

  @Post('items/:itemId/movetowishlist')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a cart line to the wishlist',
    description:
      'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Adds the line to the wishlist with its quantity and values, with every check of adding to the wishlist (stock is not checked), and removes it from the cart, in one transaction. If the wishlist refuses it, the line stays in the cart; of requests racing to move the same line, one moves it and the others get 404. Returns the cart.',
  })
  @ApiParam({
    name: 'itemId',
    schema: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
    example: '6750a1b2c3d4e5f601234567',
    description: 'The cart line id (`Items[].Id`).',
  })
  @ApiOkResponse({
    description: 'The cart without the line.',
    type: CartResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers or the line id are invalid, or the wishlist refuses the line: the wishlist is off, the product is no longer sold, its options changed, or the wishlist would hold more than the maximum. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: "There is no such line in the caller's cart.",
    type: MobileErrorResponseDto,
  })
  async moveToWishlist(
    @Param('itemId', ParseObjectIdPipe) itemId: string,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const shopper = await this.owners.shopperFor(session, client);
    return this.wishlistService.moveFromCart(shopper, itemId);
  }
}
