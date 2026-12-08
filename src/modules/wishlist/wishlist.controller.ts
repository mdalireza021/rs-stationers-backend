import {
  Body,
  Controller,
  Delete,
  Get,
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
  ApiBody,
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
import {
  AddToWishlistRequestDto,
  AddToWishlistResponseDto,
  WishlistResponseDto,
} from './dto/wishlist.dto.js';
import { WishlistService } from './wishlist.service.js';

const ITEM_ID_PARAM = ApiParam({
  name: 'itemId',
  schema: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
  example: '6750a1b2c3d4e5f601234567',
  description: 'The wishlist line id (`Items[].Id`).',
});

const ITEM_NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: "There is no such line in the caller's wishlist.",
  type: MobileErrorResponseDto,
});

const WISHLIST_OWNER_NOTE =
  "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. A signed-in customer's wishlist follows the account; a guest's belongs to the `deviceId` and moves to the account on sign-in.";

@ApiTags(API_TAGS.WISHLIST)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('wishlist')
export class WishlistController {
  constructor(
    private readonly wishlistService: WishlistService,
    private readonly owners: CartOwnerService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get the wishlist',
    description: `${WISHLIST_OWNER_NOTE} Returns every line at today's prices, whether each is in stock, and the number of items in the wishlist and the cart. Lines that can no longer be moved to the cart as they are (the product is no longer sold, its options changed, a quantity outside its limits) stay with \`Warnings\`.`,
  })
  @ApiOkResponse({ description: 'The wishlist.', type: WishlistResponseDto })
  async getWishlist(
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<WishlistResponseDto> {
    const shopper = await this.owners.shopperFor(session, client);
    return this.wishlistService.getWishlist(shopper);
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add a product to the wishlist',
    description: `${WISHLIST_OWNER_NOTE} Send the product, the quantity and the selected value of every required attribute, as when adding to the cart. Adding the same product with the same values again raises that line's quantity, within the product's minimum and maximum. Products that are out of stock can be added. Returns the line's new quantity and the number of items in the wishlist.`,
  })
  @ApiBody({
    type: AddToWishlistRequestDto,
    examples: {
      withAttributes: {
        summary: 'Sneaker, size L, red',
        value: {
          Data: {
            ProductId: 1001,
            Quantity: 1,
            Attributes: [
              { AttributeId: 1, ValueIds: [12] },
              { AttributeId: 2, ValueIds: [21] },
            ],
          },
        },
      },
      withoutAttributes: {
        summary: 'Product without attributes (eraser)',
        value: { Data: { ProductId: 1003, Quantity: 1, Attributes: null } },
      },
    },
  })
  @ApiOkResponse({
    description: 'The product was added.',
    type: AddToWishlistResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header or the body is invalid, or the product cannot be added: an invalid or incomplete selection, a variant that is not sold, or a quantity outside the limits. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'There is no such product, or it is not published.',
    type: MobileErrorResponseDto,
  })
  async addToWishlist(
    @Body() request: AddToWishlistRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<AddToWishlistResponseDto> {
    const owner = await this.owners.forRequest(session, client);
    return this.wishlistService.addToWishlist(owner, request);
  }

  @Delete('items/:itemId')
  @ApiOperation({
    summary: 'Remove a wishlist line',
    description: `${WISHLIST_OWNER_NOTE} Removes the line, whatever its warnings. Returns the whole wishlist.`,
  })
  @ITEM_ID_PARAM
  @ApiOkResponse({
    description: 'The wishlist without the line.',
    type: WishlistResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The headers or the line id are invalid.',
    type: MobileErrorResponseDto,
  })
  @ITEM_NOT_FOUND_DOCS
  async removeItem(
    @Param('itemId', ParseObjectIdPipe) itemId: string,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<WishlistResponseDto> {
    const shopper = await this.owners.shopperFor(session, client);
    return this.wishlistService.removeItem(shopper, itemId);
  }

  @Post('items/:itemId/movetocart')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a wishlist line to the cart',
    description: `${WISHLIST_OWNER_NOTE} Adds the line to the cart with its quantity and values, with every check of adding to the cart (including stock), and removes it from the wishlist, in one transaction. If the cart refuses it, the line stays in the wishlist; of requests racing to move the same line, one moves it and the others get 404. Returns the wishlist, with the new number of items in the cart.`,
  })
  @ITEM_ID_PARAM
  @ApiOkResponse({
    description: 'The wishlist without the line.',
    type: WishlistResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers or the line id are invalid, or the cart refuses the line: the product is no longer sold, its options changed, the quantity is outside its limits or there is not enough stock. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ITEM_NOT_FOUND_DOCS
  async moveToCart(
    @Param('itemId', ParseObjectIdPipe) itemId: string,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<WishlistResponseDto> {
    const shopper = await this.owners.shopperFor(session, client);
    return this.wishlistService.moveToCart(shopper, itemId);
  }
}
