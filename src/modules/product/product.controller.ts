import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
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
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { cartOwner } from '../shopping-cart/cart-owner.js';
import {
  AttributeChangeRequestDto,
  AttributeChangeResponseDto,
} from './dto/attribute-change.dto.js';
import { ProductDetailsResponseDto } from './dto/product-details.dto.js';
import { ProductService } from './product.service.js';

const PRODUCT_ID_PARAM = ApiParam({
  name: 'productId',
  type: Number,
  example: 1001,
  description: 'The product id.',
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such product, or it is not published.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.PRODUCT)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@ApiClientHeaders('optional', MobileErrorResponseDto)
// Errors use the mobile app's Data/Message/ErrorList envelope too.
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('product')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Get(':productId')
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get product details',
    description:
      "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Returns everything on the product page: pictures, descriptions, brands, specifications, tags, delivery and free shipping, the attributes with their values, and the wishlist and cart flags. Price, discount, SKU, stock and picture are those of the pre-selected values. `TotalShoppingCartProducts` counts the caller's cart: the customer's, or this device's for guests.",
  })
  @PRODUCT_ID_PARAM
  @ApiOkResponse({
    description: 'The product page.',
    type: ProductDetailsResponseDto,
  })
  @NOT_FOUND_DOCS
  getDetails(
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentUser() customer: AuthenticatedCustomer | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<ProductDetailsResponseDto> {
    return this.productService.getDetails(
      productId,
      cartOwner(customer, client),
    );
  }

  @Post(':productId/attributechange')
  @HttpCode(HttpStatus.OK)
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Recalculate the product for the selected attributes',
    description:
      'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Call it whenever the customer changes an attribute value, sending the whole selection so far (it may be partial). Returns the price, old price and discount, SKU, stock and picture for that selection, with the same names as in the product details, so the app can merge them in. A partial selection is not an error: `IsSelectionComplete` is false and `MissingAttributeIds` lists the required attributes still to choose.',
  })
  @PRODUCT_ID_PARAM
  @ApiBody({
    type: AttributeChangeRequestDto,
    examples: {
      complete: {
        summary: 'Size L, red',
        value: {
          Data: {
            Attributes: [
              { AttributeId: 1, ValueIds: [12] },
              { AttributeId: 2, ValueIds: [21] },
            ],
          },
        },
      },
      partial: {
        summary: 'Only a size chosen',
        value: { Data: { Attributes: [{ AttributeId: 1, ValueIds: [13] }] } },
      },
    },
  })
  @ApiOkResponse({
    description: 'The product for this selection.',
    type: AttributeChangeResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header or the body is invalid, or the selection names an attribute or value the product does not have, repeats an attribute, or gives several values to a single-choice attribute.',
    type: MobileErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  changeAttributes(
    @Param('productId', ParseIntPipe) productId: number,
    @Body() request: AttributeChangeRequestDto,
  ): Promise<AttributeChangeResponseDto> {
    return this.productService.changeAttributes(productId, request);
  }
}
