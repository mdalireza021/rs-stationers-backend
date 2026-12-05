import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  type StreamableFile,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CSV_EXPORT_NOTE,
  CsvExportRoute,
} from '../../common/csv/csv-export.decorator.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { AuditRead } from '../activity-log/activity-log.decorators.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ADMIN_NOTE,
  ApiIdParam,
  ApiNotFound,
  ApiWriteErrors,
} from './admin-docs.js';
import { AdminEmptyResponseDto } from './dto/admin/admin-common.dto.js';
import {
  AdminProductDto,
  AdminProductFilterQueryDto,
  AdminProductListQueryDto,
  AdminProductPageDto,
  AdminProductPageResponseDto,
  AdminProductResponseDto,
  ProductFormDto,
  ProductPublishedFormDto,
  ProductStockFormDto,
} from './dto/admin/admin-product.dto.js';
import { ProductAdminService } from './product-admin.service.js';

const PRODUCT_ID = 'productId';
const PRODUCT_RULES =
  'Ids of pictures, attributes and values must be unique where they live; values, combinations and pictures must refer to ones the product has; single-choice attributes take one value per combination; the minimum quantity may not exceed the maximum; no choice of values may cost 0 or less (an overridden price of 0, or adjustments that take the price to 0); categories and brands must exist.';

@ApiTags(API_TAGS.ADMIN_PRODUCTS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/products')
export class AdminProductController {
  constructor(private readonly products: ProductAdminService) {}

  @Get()
  @ResponseMessage('Products')
  @ApiOperation({
    summary: 'List products',
    description: `${ADMIN_NOTE} Returns a page of the products that are not deleted, published or not, newest first. Filter by text in the name, SKU or seName, by category, brand or published state.`,
  })
  @ApiOkResponse({ type: AdminProductPageResponseDto })
  list(@Query() query: AdminProductListQueryDto): Promise<AdminProductPageDto> {
    return this.products.list(query);
  }

  @Get('export')
  @CsvExportRoute()
  @AuditRead()
  @ApiOperation({
    summary: 'Export products',
    description: `${ADMIN_NOTE} The products that pass the list's filters, newest first, one line each with prices, stock, categories and brands; \`combinationStock\` is the stock of all of a product's attribute combinations. ${CSV_EXPORT_NOTE}`,
  })
  export(@Query() query: AdminProductFilterQueryDto): Promise<StreamableFile> {
    return this.products.export(query);
  }

  @Get(':productId')
  @ResponseMessage('Product')
  @ApiOperation({
    summary: 'Get a product',
    description: `${ADMIN_NOTE} Returns everything stored, published or not.`,
  })
  @ApiIdParam(PRODUCT_ID, 1001)
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiNotFound('product')
  get(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<AdminProductDto> {
    return this.products.get(productId);
  }

  @Post()
  @ResponseMessage('Product created')
  @ApiOperation({
    summary: 'Create a product',
    description: `${ADMIN_NOTE} Send the whole product with its pictures, specifications, attributes and combinations. ${PRODUCT_RULES}`,
  })
  @ApiCreatedResponse({ type: AdminProductResponseDto })
  @ApiWriteErrors('product')
  create(@Body() form: ProductFormDto): Promise<AdminProductDto> {
    return this.products.create(form);
  }

  @Put(':productId')
  @ResponseMessage('Product saved')
  @ApiOperation({
    summary: 'Replace a product',
    description: `${ADMIN_NOTE} Send the whole product; anything left out takes its default, except the seName, \`published\` and stock, which keep their stored values. Stock that orders take while the edit is saved is never overwritten. ${PRODUCT_RULES} Cart lines with values the product no longer has show a warning.`,
  })
  @ApiIdParam(PRODUCT_ID, 1001)
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiWriteErrors(
    'product',
    'or the product kept changing (orders taking stock) while the edit was saved; nothing was changed, so send it again',
  )
  @ApiNotFound('product')
  replace(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: ProductFormDto,
  ): Promise<AdminProductDto> {
    return this.products.replace(productId, form);
  }

  @Put(':productId/published')
  @ResponseMessage('Product saved')
  @ApiOperation({
    summary: 'Publish or hide a product',
    description: `${ADMIN_NOTE} A hidden product leaves the store; cart lines show it is no longer available.`,
  })
  @ApiIdParam(PRODUCT_ID, 1001)
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiNotFound('product')
  setPublished(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: ProductPublishedFormDto,
  ): Promise<AdminProductDto> {
    return this.products.setPublished(productId, form.published);
  }

  @Put(':productId/stock')
  @ResponseMessage('Stock saved')
  @ApiOperation({
    summary: 'Set the stock of a product or a combination',
    description: `${ADMIN_NOTE} For a product with combinations, give the combination's values in \`attributes\`; for one without, leave them out.`,
  })
  @ApiIdParam(PRODUCT_ID, 1001)
  @ApiOkResponse({ type: AdminProductResponseDto })
  @ApiWriteErrors('product')
  @ApiNotFound('product')
  setStock(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: ProductStockFormDto,
  ): Promise<AdminProductDto> {
    return this.products.setStock(productId, form);
  }

  @Delete(':productId')
  @ResponseMessage('Product deleted')
  @ApiOperation({
    summary: 'Delete a product',
    description: `${ADMIN_NOTE} A soft delete: the product leaves the store and the admin lists but stays stored, since carts and orders refer to it.`,
  })
  @ApiIdParam(PRODUCT_ID, 1001)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @ApiNotFound('product')
  async delete(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<null> {
    await this.products.delete(productId);
    return null;
  }
}
