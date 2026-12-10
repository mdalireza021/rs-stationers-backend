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
} from './dto/variant-image.dto.js';
import { VariantMediaService } from './variant-media.service.js';

const PRODUCT_ID = 'productId';
const VARIANT_ID = 'variantId';
const IMAGE_ID = 'imageId';
const NOT_FOUND =
  '`PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND` or `VARIANT_IMAGE_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_VARIANTS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products/:productId/variants/:variantId/images')
export class AdminVariantImagesController {
  constructor(private readonly images: VariantMediaService) {}

  @Get()
  @ResponseMessage('Variant images')
  @ApiOperation({ summary: 'Images of a variant', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @notFoundDocs(NOT_FOUND)
  list(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<VariantImageDto[]> {
    return this.images.list(productId, variantId);
  }

  @Post()
  @ResponseMessage('Image added')
  @ApiOperation({
    summary: 'Add a variant image',
    description: `${ADMIN_NOTE} Upload the file with the picture routes first.`,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiCreatedResponse({ type: VariantImageListResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  add(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Body() form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    return this.images.add(productId, variantId, form);
  }

  @Put(':imageId')
  @ResponseMessage('Image saved')
  @ApiOperation({
    summary: 'Replace a variant image',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @idParam(IMAGE_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  update(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Param(IMAGE_ID, ParsePositiveIntPipe) imageId: number,
    @Body() form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    return this.images.update(productId, variantId, imageId, form);
  }

  @Delete(':imageId')
  @ResponseMessage('Image removed')
  @ApiOperation({
    summary: 'Remove a variant image',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @idParam(IMAGE_ID)
  @ApiOkResponse({ type: VariantImageListResponseDto })
  @notFoundDocs(NOT_FOUND)
  delete(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Param(IMAGE_ID, ParsePositiveIntPipe) imageId: number,
  ): Promise<VariantImageDto[]> {
    return this.images.delete(productId, variantId, imageId);
  }
}
