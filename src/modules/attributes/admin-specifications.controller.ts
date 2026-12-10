import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  idParam,
  notFoundDocs,
} from './admin-docs.js';
import {
  SpecificationDto,
  SpecificationListFormDto,
  SpecificationListResponseDto,
} from './dto/specification.dto.js';
import { SpecificationsService } from './specifications.service.js';

const PRODUCT_ID = 'productId';

@ApiTags(API_TAGS.ADMIN_ATTRIBUTES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/products/:productId/specifications')
export class AdminSpecificationsController {
  constructor(private readonly specifications: SpecificationsService) {}

  @Get()
  @ResponseMessage('Specifications')
  @ApiOperation({
    summary: 'Specifications of a product',
    description: ADMIN_NOTE,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: SpecificationListResponseDto })
  @notFoundDocs('`PRODUCT_NOT_FOUND`.')
  get(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
  ): Promise<SpecificationDto[]> {
    return this.specifications.get(productId);
  }

  @Put()
  @ResponseMessage('Specifications saved')
  @ApiOperation({
    summary: 'Replace the specifications of a product',
    description: `${ADMIN_NOTE} Only attributes of the product's categories are accepted and required ones must be present. Nothing is saved if anything is wrong (\`SPECIFICATIONS_INVALID\`).`,
  })
  @idParam(PRODUCT_ID)
  @ApiOkResponse({ type: SpecificationListResponseDto })
  @badRequestDocs
  @notFoundDocs('`PRODUCT_NOT_FOUND`.')
  replace(
    @Param(PRODUCT_ID, ParsePositiveIntPipe) productId: number,
    @Body() form: SpecificationListFormDto,
  ): Promise<SpecificationDto[]> {
    return this.specifications.replace(productId, form.specifications);
  }
}
