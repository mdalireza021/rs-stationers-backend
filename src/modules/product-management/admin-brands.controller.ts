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
  BrandDto,
  BrandFormDto,
  BrandPageResponseDto,
  BrandQueryDto,
  BrandResponseDto,
  StatusFormDto,
} from './dto/taxonomy.dto.js';
import { BrandsService } from './brands.service.js';

const ID = 'brandId';
const NOT_FOUND = '`BRAND_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_BRANDS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/brands')
export class AdminBrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  @ResponseMessage('Brands')
  @ApiOperation({ summary: 'List brands', description: ADMIN_NOTE })
  @ApiOkResponse({ type: BrandPageResponseDto })
  @badRequestDocs
  list(@Query() query: BrandQueryDto): Promise<Page<BrandDto>> {
    return this.brands.list(query);
  }

  @Get(':brandId')
  @ResponseMessage('Brand')
  @ApiOperation({ summary: 'Get a brand', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: BrandResponseDto })
  @notFoundDocs(NOT_FOUND)
  get(@Param(ID, ParsePositiveIntPipe) id: number): Promise<BrandDto> {
    return this.brands.get(id);
  }

  @Post()
  @ResponseMessage('Brand created')
  @ApiOperation({ summary: 'Create a brand', description: ADMIN_NOTE })
  @ApiCreatedResponse({ type: BrandResponseDto })
  @badRequestDocs
  @conflictDocs('`SLUG_IN_USE`.')
  create(@Body() form: BrandFormDto): Promise<BrandDto> {
    return this.brands.create(form);
  }

  @Put(':brandId')
  @ResponseMessage('Brand saved')
  @ApiOperation({
    summary: 'Replace a brand',
    description: `${ADMIN_NOTE} Omitted optional fields are cleared; \`slug\` stays.`,
  })
  @idParam(ID)
  @ApiOkResponse({ type: BrandResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`SLUG_IN_USE`.')
  update(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() form: BrandFormDto,
  ): Promise<BrandDto> {
    return this.brands.update(id, form);
  }

  @Patch(':brandId/status')
  @ResponseMessage('Brand saved')
  @ApiOperation({
    summary: 'Change the status of a brand',
    description: ADMIN_NOTE,
  })
  @idParam(ID)
  @ApiOkResponse({ type: BrandResponseDto })
  @badRequestDocs
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('')
  setStatus(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() body: StatusFormDto,
  ): Promise<BrandDto> {
    return this.brands.setStatus(id, body.status);
  }

  @Delete(':brandId')
  @ResponseMessage('Brand deleted')
  @ApiOperation({ summary: 'Delete a brand', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`BRAND_IN_USE`.')
  async delete(@Param(ID, ParsePositiveIntPipe) id: number): Promise<null> {
    await this.brands.delete(id);
    return null;
  }
}
