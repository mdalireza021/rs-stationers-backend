import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  idParam,
  notFoundDocs,
} from '../attributes/admin-docs.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  VariantImageDto,
  VariantImageFormDto,
  VariantImageListResponseDto,
} from '../variants/dto/variant-image.dto.js';
import { ProductImagesService } from './product-images.service.js';

const PRODUCT_ID = 'productId';
const IMAGE_ID = 'imageId';
const NOT_FOUND = '`PRODUCT_NOT_FOUND` or `PRODUCT_IMAGE_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_CATALOG_PRODUCTS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products/:productId/images')
export class AdminProductImagesController {
  constructor(private readonly images: ProductImagesService) {}

  @Get()
  @ResponseMessage('Product images')
  @ApiOperation({ summary: 'Images of a product', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @notFoundDocs(NOT_FOUND)
  list(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<VariantImageDto[]> {
    return this.images.list(productId);
  }

  @Post()
  @ResponseMessage('Image added')
  @ApiOperation({
    summary: 'Add a product image',
    description: `${ADMIN_NOTE} Upload the file with the picture routes first.`,
  })
  @idParam(PRODUCT_ID)
  @ApiCreatedResponse({ type: VariantImageListResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  add(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    return this.images.add(productId, form);
  }

  @Put(':imageId')
  @ResponseMessage('Image saved')
  @ApiOperation({
    summary: 'Replace a product image',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(IMAGE_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  update(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(IMAGE_ID, ParsePositiveIntPipe) imageId: number,
    @Body() form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    return this.images.update(productId, imageId, form);
  }

  @Delete(':imageId')
  @ResponseMessage('Image removed')
  @ApiOperation({
    summary: 'Remove a product image',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(IMAGE_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @notFoundDocs(NOT_FOUND)
  delete(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(IMAGE_ID, ParsePositiveIntPipe) imageId: number,
  ): Promise<VariantImageDto[]> {
    return this.images.delete(productId, imageId);
  }
}
