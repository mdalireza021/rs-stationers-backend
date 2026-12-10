import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
import { AdminEmptyResponseDto } from '../../common/dto/api-response.dto.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { SkipActivityLog } from '../activity-log/activity-log.decorators.js';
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
  GenerateResponseDto,
  GenerateResultDto,
  GenerateVariantsDto,
  PreviewDto,
  PreviewResponseDto,
  PreviewVariantsDto,
} from './dto/generator.dto.js';
import {
  VariantAxesFormDto,
  VariantAxisDto,
  VariantAxisListResponseDto,
  VariantCreateDto,
  VariantDto,
  VariantListResponseDto,
  VariantResponseDto,
  VariantStatusFormDto,
  VariantUpdateDto,
} from './dto/variant.dto.js';
import { VariantAxesService } from './variant-axes.service.js';
import { VariantGeneratorService } from './variant-generator.service.js';
import { VariantsService } from './variants.service.js';

const PRODUCT_ID = 'productId';
const VARIANT_ID = 'variantId';
const NO_PRODUCT = '`PRODUCT_NOT_FOUND`.';
const NO_VARIANT = '`PRODUCT_NOT_FOUND` or `VARIANT_NOT_FOUND`.';
const SAVE_CONFLICTS =
  '`VARIANT_SKU_IN_USE`, `VARIANT_BARCODE_IN_USE`, `VARIANT_COMBINATION_EXISTS`, `SIMPLE_PRODUCT_HAS_VARIANT`, `LAST_ACTIVE_VARIANT` or `VARIANT_NOT_SELLABLE`.';

@ApiTags(API_TAGS.ADMIN_VARIANTS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products/:productId')
export class AdminVariantsController {
  constructor(
    private readonly variants: VariantsService,
    private readonly axes: VariantAxesService,
    private readonly generator: VariantGeneratorService,
  ) {}

  @Get('variant-axes')
  @ResponseMessage('Variant axes')
  @ApiOperation({
    summary: 'Variant axes of a product',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantAxisListResponseDto })
  @notFoundDocs(NO_PRODUCT)
  getAxes(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<VariantAxisDto[]> {
    return this.axes.get(productId);
  }

  @Put('variant-axes')
  @ResponseMessage('Variant axes saved')
  @ApiOperation({
    summary: 'Set the variant axes',
    description: `${ADMIN_NOTE} Variant options of the product's categories, required ones included. An axis cannot be removed while variants exist.`,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantAxisListResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_PRODUCT)
  @conflictDocs('`VARIANT_AXES_IN_USE`.')
  setAxes(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: VariantAxesFormDto,
  ): Promise<VariantAxisDto[]> {
    return this.axes.set(productId, form.axes);
  }

  @Post('variants/preview')
  @HttpCode(HttpStatus.OK)
  @SkipActivityLog()
  @ResponseMessage('Variant preview')
  @ApiOperation({
    summary: 'Preview generated variants',
    description: `${ADMIN_NOTE} Every combination of the chosen options. Saves nothing.`,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: PreviewResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_PRODUCT)
  preview(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: PreviewVariantsDto,
  ): Promise<PreviewDto> {
    return this.generator.preview(productId, form);
  }

  @Post('variants/generate')
  @ResponseMessage('Variants generated')
  @ApiOperation({
    summary: 'Save previewed variants',
    description: `${ADMIN_NOTE} Saves the listed combinations that do not exist yet, all or none. Existing variants are never changed or deleted.`,
  })
  @idParam(PRODUCT_ID)
  @ApiCreatedResponse({ type: GenerateResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_PRODUCT)
  @conflictDocs(SAVE_CONFLICTS)
  generate(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: GenerateVariantsDto,
  ): Promise<GenerateResultDto> {
    return this.generator.generate(productId, form);
  }

  @Get('variants')
  @ResponseMessage('Variants')
  @ApiOperation({ summary: 'List variants', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: VariantListResponseDto })
  @notFoundDocs(NO_PRODUCT)
  list(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<VariantDto[]> {
    return this.variants.list(productId);
  }

  @Get('variants/:variantId')
  @ResponseMessage('Variant')
  @ApiOperation({ summary: 'Get a variant', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantResponseDto })
  @notFoundDocs(NO_VARIANT)
  get(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<VariantDto> {
    return this.variants.get(productId, variantId);
  }

  @Post('variants')
  @ResponseMessage('Variant created')
  @ApiOperation({ summary: 'Create a variant', description: ADMIN_NOTE })
  @idParam(PRODUCT_ID)
  @ApiCreatedResponse({ type: VariantResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_PRODUCT)
  @conflictDocs(SAVE_CONFLICTS)
  create(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: VariantCreateDto,
  ): Promise<VariantDto> {
    return this.variants.create(productId, form);
  }

  @Put('variants/:variantId')
  @ResponseMessage('Variant saved')
  @ApiOperation({
    summary: 'Replace a variant',
    description: `${ADMIN_NOTE} \`optionIds\`, \`status\` and \`position\` stay if left out; the other optional fields are cleared.`,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  @conflictDocs(SAVE_CONFLICTS)
  update(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Body() form: VariantUpdateDto,
  ): Promise<VariantDto> {
    return this.variants.update(productId, variantId, form);
  }

  @Patch('variants/:variantId/status')
  @ResponseMessage('Variant saved')
  @ApiOperation({
    summary: 'Activate or deactivate a variant',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: VariantResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_VARIANT)
  @conflictDocs('`LAST_ACTIVE_VARIANT` or `VARIANT_NOT_SELLABLE`.')
  setStatus(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
    @Body() form: VariantStatusFormDto,
  ): Promise<VariantDto> {
    return this.variants.setStatus(productId, variantId, form.status);
  }

  @Delete('variants/:variantId')
  @ResponseMessage('Variant deleted')
  @ApiOperation({
    summary: 'Delete a variant',
    description: `${ADMIN_NOTE} Its SKU stays reserved.`,
  })
  @idParam(PRODUCT_ID)
  @idParam(VARIANT_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(NO_VARIANT)
  @conflictDocs('`LAST_ACTIVE_VARIANT` or `VARIANT_HAS_RESERVATIONS`.')
  async delete(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Param(VARIANT_ID, ParsePositiveIntPipe) variantId: number,
  ): Promise<null> {
    await this.variants.delete(productId, variantId);
    return null;
  }
}
