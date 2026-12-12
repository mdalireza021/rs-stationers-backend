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
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';
import { CartOwnerService } from './cart-owner.service.js';
import {
  AddToCartRequestDto,
  AddToCartResponseDto,
} from './dto/add-to-cart.dto.js';
import { CartResponseDto, UpdateCartItemRequestDto } from './dto/cart.dto.js';
import {
  CartProductsResponseDto,
  SetProductQuantityRequestDto,
  SetProductQuantityResponseDto,
} from './dto/cart-product.dto.js';
import { ShoppingCartService } from './shopping-cart.service.js';

const ITEM_ID_PARAM = ApiParam({
  name: 'itemId',
  schema: { type: 'integer', minimum: 1 },
  example: 42,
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
    const shopper = await this.cartOwners.shopperFor(session, client);
    return this.shoppingCartService.getCart(shopper);
  }

  @Get('products')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get the quantity of each product in the cart',
    description: `${CART_OWNER_NOTE} For the quantity control on product cards: one entry per product in the cart, with how many it holds, and the number of items for the cart badge. Prices nothing, so it is cheaper than \`GET /shoppingcart\`.`,
  })
  @ApiOkResponse({
    description: 'The products in the cart.',
    type: CartProductsResponseDto,
  })
  async getProductQuantities(
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartProductsResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.getProductQuantities(owner);
  }

  @Put('products/:productId')
  @SkipResponseWrap()
  @RateLimit(RATE_LIMITS.cartWrite, { errorType: MobileErrorResponseDto })
  @ApiOperation({
    summary: 'Set the quantity of a product from its card',
    description: `${CART_OWNER_NOTE} Sets how many of the product the cart holds: adds it, raises or lowers the quantity, or removes it with 0. Sending the same request again changes nothing. A product with attributes is not changed: \`RedirectToProductDetails\` is true, so open its details page and add it with \`POST /shoppingcart/items\`.`,
  })
  @ApiParam({
    name: 'productId',
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1003,
    description: 'The product id.',
  })
  @ApiBody({
    type: SetProductQuantityRequestDto,
    examples: {
      add: { summary: 'The first +', value: { Data: { Quantity: 1 } } },
      remove: { summary: 'Remove', value: { Data: { Quantity: 0 } } },
    },
  })
  @ApiOkResponse({
    description:
      'The quantity was set, or `RedirectToProductDetails` is true and nothing changed.',
    type: SetProductQuantityResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers, the product id or the body is invalid, or the product cannot be bought in that quantity. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'There is no such product, or it is not published.',
    type: MobileErrorResponseDto,
  })
  async setProductQuantity(
    @Param('productId', ParsePositiveIntPipe) productId: number,
    @Body() request: SetProductQuantityRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<SetProductQuantityResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    return this.shoppingCartService.setProductQuantity(
      owner,
      productId,
      request.Data.Quantity,
    );
  }

  @Put('items/:itemId')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Change the quantity of a cart line',
    description: `${CART_OWNER_NOTE} Sets the line to the new quantity. With the cart's other lines of the product, it must respect the product's minimum and maximum, and with the lines that share its stock, the stock. Returns the whole cart.`,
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
    @Param('itemId', ParsePositiveIntPipe) itemId: number,
    @Body() request: UpdateCartItemRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const shopper = await this.cartOwners.shopperFor(session, client);
    return this.shoppingCartService.updateItem(shopper, itemId, request);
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
    @Param('itemId', ParsePositiveIntPipe) itemId: number,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CartResponseDto> {
    const shopper = await this.cartOwners.shopperFor(session, client);
    return this.shoppingCartService.removeItem(shopper, itemId);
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
    const shopper = await this.cartOwners.shopperFor(session, client);
    return this.shoppingCartService.clearCart(shopper);
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @RateLimit(RATE_LIMITS.cartWrite, { errorType: MobileErrorResponseDto })
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Add a product to the cart',
    description:
      "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. A signed-in customer's cart follows the account; a guest's belongs to the `deviceId`. Send the product, the quantity and the selected value of every required attribute. Adding the same product with the same values again raises that line's quantity. With what the cart already holds of the product, in any line, the quantity must respect the product's minimum and maximum, and with the lines that share its stock, the stock of the selected variant. Returns the line's new quantity and the number of items in the cart.",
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
