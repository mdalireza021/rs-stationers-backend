import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { AdminEmptyResponseDto } from '../../common/dto/api-response.dto.js';
import type { Page } from '../../common/paging.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  conflictDocs,
  idParam,
  notFoundDocs,
} from '../attributes/admin-docs.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ProductCreateDto,
  ProductDto,
  CatalogProductFormDto,
  ProductListItemDto,
  ProductPageResponseDto,
  ProductQueryDto,
  ProductResponseDto,
  ProductStatusFormDto,
} from './dto/product.dto.js';
import { ProductsService } from './products.service.js';

const ID = 'productId';
const NOT_FOUND = '`PRODUCT_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_CATALOG_PRODUCTS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ResponseMessage('Products')
  @ApiOperation({ summary: 'List products', description: ADMIN_NOTE })
  @ApiOkResponse({ type: ProductPageResponseDto })
  @badRequestDocs
  list(@Query() query: ProductQueryDto): Promise<Page<ProductListItemDto>> {
    return this.products.list(query);
  }

  @Get(':productId')
  @ResponseMessage('Product')
  @ApiOperation({ summary: 'Get a product', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: ProductResponseDto })
  @notFoundDocs(NOT_FOUND)
  get(@Param(ID, ParsePositiveIntPipe) id: number): Promise<ProductDto> {
    return this.products.get(id);
  }

  @Post()
  @ResponseMessage('Product created')
  @ApiOperation({ summary: 'Create a product', description: ADMIN_NOTE })
  @ApiCreatedResponse({ type: ProductResponseDto })
  @badRequestDocs
  @conflictDocs('`SLUG_IN_USE` or `VARIANT_SKU_IN_USE`.')
  create(@Body() form: ProductCreateDto): Promise<ProductDto> {
    return this.products.create(form);
  }

  @Put(':productId')
  @ResponseMessage('Product saved')
  @ApiOperation({
    summary: 'Replace a product',
    description: `${ADMIN_NOTE} Omitted optional fields are cleared; \`slug\` stays.`,
  })
  @idParam(ID)
  @ApiOkResponse({ type: ProductResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs(
    '`SLUG_IN_USE`, `PRODUCT_HAS_VARIANTS`, `PRODUCT_AXES_NEED_CATEGORY` or `PRODUCT_NOT_PUBLISHABLE`.',
  )
  update(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() form: CatalogProductFormDto,
  ): Promise<ProductDto> {
    return this.products.update(id, form);
  }

  @Patch(':productId/status')
  @ResponseMessage('Product saved')
  @ApiOperation({
    summary: 'Change the status of a product',
    description: ADMIN_NOTE,
  })
  @idParam(ID)
  @ApiOkResponse({ type: ProductResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`PRODUCT_NOT_PUBLISHABLE`.')
  setStatus(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() body: ProductStatusFormDto,
  ): Promise<ProductDto> {
    return this.products.setStatus(id, body.status);
  }

  @Delete(':productId')
  @ResponseMessage('Product deleted')
  @ApiOperation({ summary: 'Delete a product', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`PRODUCT_HAS_RESERVATIONS`.')
  async delete(@Param(ID, ParsePositiveIntPipe) id: number): Promise<null> {
    await this.products.delete(id);
    return null;
  }
}
