import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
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
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CartOwnerService } from './cart-owner.service.js';
import {
  AddToCartRequestDto,
  AddToCartResponseDto,
} from './dto/add-to-cart.dto.js';
import { ShoppingCartService } from './shopping-cart.service.js';

@ApiTags(API_TAGS.SHOPPING_CART)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// Errors use the mobile app's Data/Message/ErrorList envelope too.
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('shoppingcart')
export class ShoppingCartController {
  constructor(
    private readonly shoppingCartService: ShoppingCartService,
    private readonly cartOwners: CartOwnerService,
  ) {}

  @Post('items')
  @HttpCode(HttpStatus.OK)
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Add a product to the cart',
    description:
      "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. A signed-in customer's cart follows the account; a guest's belongs to the `deviceId`. Send the product, the quantity and the selected value of every required attribute. Adding the same product with the same values again raises that line's quantity. The line may not exceed the product's minimum and maximum quantity or the stock of the selected variant. Returns the line's new quantity and the number of items in the cart.",
  })
  @ApiBody({
    type: AddToCartRequestDto,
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
      notebook: {
        summary: 'Notebook, 200 pages',
        value: {
          Data: {
            ProductId: 1002,
            Quantity: 2,
            Attributes: [{ AttributeId: 1, ValueIds: [12] }],
          },
        },
      },
      withoutAttributes: {
        summary: 'Product without attributes (eraser)',
        value: { Data: { ProductId: 1003, Quantity: 3, Attributes: null } },
      },
    },
  })
  @ApiOkResponse({
    description: 'The product was added.',
    type: AddToCartResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header or the body is invalid, or the product cannot be added: an invalid or incomplete selection, a quantity outside the limits, or not enough stock. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'There is no such product, or it is not published.',
    type: MobileErrorResponseDto,
  })
  async addToCart(
    @Body() request: AddToCartRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<AddToCartResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.addToCart(owner, request);
  }
}
