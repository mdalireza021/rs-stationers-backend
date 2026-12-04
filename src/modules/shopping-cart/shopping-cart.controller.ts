import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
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
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CartOwnerService } from './cart-owner.service.js';
import {
  AddToCartRequestDto,
  AddToCartResponseDto,
} from './dto/add-to-cart.dto.js';
import { CartResponseDto, UpdateCartItemRequestDto } from './dto/cart.dto.js';
import {
  EstimateShippingQueryDto,
  EstimateShippingResponseDto,
} from '../shipping/dto/estimate-shipping.dto.js';
import { ShoppingCartService } from './shopping-cart.service.js';

const ITEM_ID_PARAM = ApiParam({
  name: 'itemId',
  schema: { type: 'string', pattern: '^[0-9a-fA-F]{24}$' },
  example: '6750a1b2c3d4e5f601234567',
  description: 'The cart line id (`Items[].Id`).',
});

const ITEM_NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: "There is no such line in the caller's cart.",
  type: MobileErrorResponseDto,
});

const CART_OWNER_NOTE =
  "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. A signed-in customer's cart follows the account; a guest's belongs to the `deviceId`.";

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

  @Get()
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get the shopping cart',
    description: `${CART_OWNER_NOTE} Returns every line priced at today's prices, the subtotal and the number of items. Lines that cannot be bought as they are (the product is no longer sold, its options changed, too little stock, a quantity outside its limits) stay in the cart with \`Warnings\`; \`IsCheckoutAllowed\` is false until they are fixed or removed, or while the subtotal is below the store's minimum order.`,
  })
  @ApiOkResponse({ description: 'The cart.', type: CartResponseDto })
  async getCart(
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.getCart(owner);
  }

  @Get('estimateshipping')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Estimate shipping',
    description: `${CART_OWNER_NOTE} Lists every shipping method that delivers to the district and city, with its price for this cart: the city's rate, else the district's, else the method's default. Shipping is free when every product ships free or the subtotal reaches the store's free-shipping amount; \`AmountToFreeShipping\` says how much is missing. Checkout charges the same prices.`,
  })
  @ApiOkResponse({
    description: 'The shipping options.',
    type: EstimateShippingResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers or the query are invalid, the district is not published, or the city is missing (for a district with cities), not published or not in the district. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  async estimateShipping(
    @Query() query: EstimateShippingQueryDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<EstimateShippingResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.estimateShipping(owner, query);
  }

  @Put('items/:itemId')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Change the quantity of a cart line',
    description: `${CART_OWNER_NOTE} Sets the line to the new quantity, which must respect the product's minimum and maximum and the variant's stock. Returns the whole cart.`,
  })
  @ITEM_ID_PARAM
  @ApiBody({
    type: UpdateCartItemRequestDto,
    examples: {
      three: { summary: 'Three items', value: { Data: { Quantity: 3 } } },
    },
  })
  @ApiOkResponse({
    description: 'The cart after the change.',
    type: CartResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers, the line id or the body is invalid, or the line cannot be bought in that quantity. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ITEM_NOT_FOUND_DOCS
  async updateItem(
    @Param('itemId', ParseObjectIdPipe) itemId: string,
    @Body() request: UpdateCartItemRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.updateItem(owner, itemId, request);
  }

  @Delete('items/:itemId')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Remove a cart line',
    description: `${CART_OWNER_NOTE} Removes the line, whatever its warnings. Returns the whole cart.`,
  })
  @ITEM_ID_PARAM
  @ApiOkResponse({
    description: 'The cart without the line.',
    type: CartResponseDto,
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
  ): Promise<CartResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.removeItem(owner, itemId);
  }

  @Delete()
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Empty the shopping cart',
    description: `${CART_OWNER_NOTE} Removes every line. Succeeds when the cart is already empty. Returns the empty cart.`,
  })
  @ApiOkResponse({ description: 'The empty cart.', type: CartResponseDto })
  async clearCart(
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.clearCart(owner);
  }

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
