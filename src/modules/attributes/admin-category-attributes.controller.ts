import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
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
import { CategoryAttributesService } from './category-attributes.service.js';
import {
  CategoryAttributeDto,
  CategoryAttributeFormDto,
  CategoryAttributeListResponseDto,
} from './dto/category-attribute.dto.js';

const CATEGORY_ID = 'categoryId';
const ATTRIBUTE_ID = 'attributeId';

@ApiTags(API_TAGS.ADMIN_ATTRIBUTES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/categories/:categoryId/attributes')
export class AdminCategoryAttributesController {
  constructor(private readonly links: CategoryAttributesService) {}

  @Get()
  @ResponseMessage('Category attributes')
  @ApiOperation({
    summary: 'Attributes of a category',
    description: `${ADMIN_NOTE} Includes those inherited from ancestors.`,
  })
  @idParam(CATEGORY_ID)
  @ApiOkResponse({ type: CategoryAttributeListResponseDto })
  @notFoundDocs('`CATEGORY_NOT_FOUND`.')
  list(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
  ): Promise<CategoryAttributeDto[]> {
    return this.links.list(categoryId);
  }

  @Put(':attributeId')
  @ResponseMessage('Category attribute saved')
  @ApiOperation({
    summary: 'Assign an attribute to a category',
    description: `${ADMIN_NOTE} Also changes an existing assignment; anything left out takes its default.`,
  })
  @idParam(CATEGORY_ID)
  @idParam(ATTRIBUTE_ID)
  @ApiOkResponse({ type: CategoryAttributeListResponseDto })
  @badRequestDocs
  @notFoundDocs('`CATEGORY_NOT_FOUND` or `ATTRIBUTE_NOT_FOUND`.')
  assign(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
    @Param(ATTRIBUTE_ID, ParsePositiveIntPipe) attributeId: number,
    @Body() form: CategoryAttributeFormDto,
  ): Promise<CategoryAttributeDto[]> {
    return this.links.assign(categoryId, attributeId, form);
  }

  @Delete(':attributeId')
  @ResponseMessage('Category attribute removed')
  @ApiOperation({
    summary: 'Remove an attribute from a category',
    description: `${ADMIN_NOTE} Only the category's own assignment can be removed here.`,
  })
  @idParam(CATEGORY_ID)
  @idParam(ATTRIBUTE_ID)
  @ApiOkResponse({ type: CategoryAttributeListResponseDto })
  @notFoundDocs(
    '`CATEGORY_NOT_FOUND`, `ATTRIBUTE_NOT_FOUND` or `CATEGORY_ATTRIBUTE_NOT_FOUND`.',
  )
  remove(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
    @Param(ATTRIBUTE_ID, ParsePositiveIntPipe) attributeId: number,
  ): Promise<CategoryAttributeDto[]> {
    return this.links.remove(categoryId, attributeId);
  }
}
