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
  CategoryDto,
  CatalogCategoryFormDto,
  CategoryPageResponseDto,
  CategoryQueryDto,
  CategoryResponseDto,
  StatusFormDto,
} from './dto/taxonomy.dto.js';
import { CategoriesService } from './categories.service.js';

const ID = 'categoryId';
const NOT_FOUND = '`CATEGORY_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_CATALOG_CATEGORIES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ResponseMessage('Categories')
  @ApiOperation({ summary: 'List categories', description: ADMIN_NOTE })
  @ApiOkResponse({ type: CategoryPageResponseDto })
  @badRequestDocs
  list(@Query() query: CategoryQueryDto): Promise<Page<CategoryDto>> {
    return this.categories.list(query);
  }

  @Get(':categoryId')
  @ResponseMessage('Category')
  @ApiOperation({ summary: 'Get a category', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: CategoryResponseDto })
  @notFoundDocs(NOT_FOUND)
  get(@Param(ID, ParsePositiveIntPipe) id: number): Promise<CategoryDto> {
    return this.categories.get(id);
  }

  @Post()
  @ResponseMessage('Category created')
  @ApiOperation({ summary: 'Create a category', description: ADMIN_NOTE })
  @ApiCreatedResponse({ type: CategoryResponseDto })
  @badRequestDocs
  @conflictDocs('`SLUG_IN_USE`.')
  create(@Body() form: CatalogCategoryFormDto): Promise<CategoryDto> {
    return this.categories.create(form);
  }

  @Put(':categoryId')
  @ResponseMessage('Category saved')
  @ApiOperation({
    summary: 'Replace a category',
    description: `${ADMIN_NOTE} Omitted optional fields are cleared; \`slug\` stays.`,
  })
  @idParam(ID)
  @ApiOkResponse({ type: CategoryResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`SLUG_IN_USE` or `CATEGORY_LOOP`.')
  update(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() form: CatalogCategoryFormDto,
  ): Promise<CategoryDto> {
    return this.categories.update(id, form);
  }

  @Patch(':categoryId/status')
  @ResponseMessage('Category saved')
  @ApiOperation({
    summary: 'Change the status of a category',
    description: ADMIN_NOTE,
  })
  @idParam(ID)
  @ApiOkResponse({ type: CategoryResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('')
  setStatus(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() body: StatusFormDto,
  ): Promise<CategoryDto> {
    return this.categories.setStatus(id, body.status);
  }

  @Delete(':categoryId')
  @ResponseMessage('Category deleted')
  @ApiOperation({ summary: 'Delete a category', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`CATEGORY_IN_USE`.')
  async delete(@Param(ID, ParsePositiveIntPipe) id: number): Promise<null> {
    await this.categories.delete(id);
    return null;
  }
}
