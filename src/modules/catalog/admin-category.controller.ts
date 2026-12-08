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
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ADMIN_NOTE,
  ApiIdParam,
  ApiNotFound,
  ApiWriteErrors,
} from './admin-docs.js';
import { CategoryAdminService } from './category-admin.service.js';
import {
  AdminCategoryDto,
  AdminCategoryListResponseDto,
  AdminCategoryResponseDto,
  CategoryFormDto,
} from './dto/admin/admin-category.dto.js';
import { AdminEmptyResponseDto } from './dto/admin/admin-common.dto.js';

const CATEGORY_ID = 'categoryId';

@ApiTags(API_TAGS.ADMIN_CATEGORIES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/categories')
export class AdminCategoryController {
  constructor(private readonly categories: CategoryAdminService) {}

  @Get()
  @ResponseMessage('Categories')
  @ApiOperation({
    summary: 'List categories',
    description: `${ADMIN_NOTE} Returns every category that is not deleted, published or not, flat and in display order; \`parentCategoryId\` gives the tree.`,
  })
  @ApiOkResponse({ type: AdminCategoryListResponseDto })
  list(): Promise<AdminCategoryDto[]> {
    return this.categories.list();
  }

  @Get(':categoryId')
  @ResponseMessage('Category')
  @ApiOperation({ summary: 'Get a category', description: ADMIN_NOTE })
  @ApiIdParam(CATEGORY_ID, 4)
  @ApiOkResponse({ type: AdminCategoryResponseDto })
  @ApiNotFound('category')
  get(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
  ): Promise<AdminCategoryDto> {
    return this.categories.get(categoryId);
  }

  @Post()
  @ResponseMessage('Category created')
  @ApiOperation({
    summary: 'Create a category',
    description: `${ADMIN_NOTE} The parent must exist. The seName is made from the name when left out.`,
  })
  @ApiCreatedResponse({ type: AdminCategoryResponseDto })
  @ApiWriteErrors('category')
  create(@Body() form: CategoryFormDto): Promise<AdminCategoryDto> {
    return this.categories.create(form);
  }

  @Put(':categoryId')
  @ResponseMessage('Category saved')
  @ApiOperation({
    summary: 'Replace a category',
    description: `${ADMIN_NOTE} Anything left out takes its default. The parent must exist and may not be the category or one of its subcategories.`,
  })
  @ApiIdParam(CATEGORY_ID, 4)
  @ApiOkResponse({ type: AdminCategoryResponseDto })
  @ApiWriteErrors('category')
  @ApiNotFound('category')
  update(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
    @Body() form: CategoryFormDto,
  ): Promise<AdminCategoryDto> {
    return this.categories.update(categoryId, form);
  }

  @Delete(':categoryId')
  @ResponseMessage('Category deleted')
  @ApiOperation({
    summary: 'Delete a category',
    description: `${ADMIN_NOTE} A soft delete: the category leaves the store and the admin lists, its subcategories move up to its parent, and products no longer list it.`,
  })
  @ApiIdParam(CATEGORY_ID, 4)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @ApiNotFound('category')
  async delete(
    @Param(CATEGORY_ID, ParsePositiveIntPipe) categoryId: number,
  ): Promise<null> {
    await this.categories.delete(categoryId);
    return null;
  }
}
