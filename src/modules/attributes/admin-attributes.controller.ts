import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  conflictDocs,
  idParam,
  notFoundDocs,
} from './admin-docs.js';
import { AttributesService } from './attributes.service.js';
import {
  AttributeCreateDto,
  AttributeDto,
  AttributeListQueryDto,
  AttributeListResponseDto,
  AttributeOptionFormDto,
  AttributeResponseDto,
  AttributeUpdateDto,
} from './dto/attribute.dto.js';

const ID = 'attributeId';
const OPTION_ID = 'optionId';
const NO_ATTRIBUTE = '`ATTRIBUTE_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_ATTRIBUTES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/attributes')
export class AdminAttributesController {
  constructor(private readonly attributes: AttributesService) {}

  @Get()
  @ResponseMessage('Attributes')
  @ApiOperation({ summary: 'List attributes', description: ADMIN_NOTE })
  @ApiOkResponse({ type: AttributeListResponseDto })
  @badRequestDocs
  list(@Query() query: AttributeListQueryDto): Promise<Page<AttributeDto>> {
    return this.attributes.list(query);
  }

  @Get(':attributeId')
  @ResponseMessage('Attribute')
  @ApiOperation({ summary: 'Get an attribute', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: AttributeResponseDto })
  @notFoundDocs(NO_ATTRIBUTE)
  get(@Param(ID, ParsePositiveIntPipe) id: number): Promise<AttributeDto> {
    return this.attributes.get(id);
  }

  @Post()
  @ResponseMessage('Attribute created')
  @ApiOperation({ summary: 'Create an attribute', description: ADMIN_NOTE })
  @ApiCreatedResponse({ type: AttributeResponseDto })
  @badRequestDocs
  @conflictDocs('`ATTRIBUTE_KEY_IN_USE`.')
  create(@Body() form: AttributeCreateDto): Promise<AttributeDto> {
    return this.attributes.create(form);
  }

  @Put(':attributeId')
  @ResponseMessage('Attribute saved')
  @ApiOperation({
    summary: 'Rename an attribute or set its unit',
    description: `${ADMIN_NOTE} The key, type and scope are fixed.`,
  })
  @idParam(ID)
  @ApiOkResponse({ type: AttributeResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_ATTRIBUTE)
  @conflictDocs('`ATTRIBUTE_UNIT_LOCKED`: products have values.')
  update(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() form: AttributeUpdateDto,
  ): Promise<AttributeDto> {
    return this.attributes.update(id, form);
  }

  @Delete(':attributeId')
  @ResponseMessage('Attribute deleted')
  @ApiOperation({ summary: 'Delete an attribute', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs(NO_ATTRIBUTE)
  @conflictDocs('`ATTRIBUTE_IN_USE`: a category or product uses it.')
  async delete(@Param(ID, ParsePositiveIntPipe) id: number): Promise<null> {
    await this.attributes.delete(id);
    return null;
  }

  @Post(':attributeId/options')
  @ResponseMessage('Option added')
  @ApiOperation({ summary: 'Add an option', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiCreatedResponse({ type: AttributeResponseDto })
  @badRequestDocs
  @notFoundDocs(NO_ATTRIBUTE)
  @conflictDocs('`ATTRIBUTE_OPTION_VALUE_IN_USE`, ignoring case.')
  addOption(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Body() form: AttributeOptionFormDto,
  ): Promise<AttributeDto> {
    return this.attributes.addOption(id, form);
  }

  @Put(':attributeId/options/:optionId')
  @ResponseMessage('Option saved')
  @ApiOperation({ summary: 'Replace an option', description: ADMIN_NOTE })
  @idParam(ID)
  @idParam(OPTION_ID)
  @ApiOkResponse({ type: AttributeResponseDto })
  @badRequestDocs
  @notFoundDocs('`ATTRIBUTE_NOT_FOUND` or `ATTRIBUTE_OPTION_NOT_FOUND`.')
  @conflictDocs('`ATTRIBUTE_OPTION_VALUE_IN_USE`, ignoring case.')
  updateOption(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Param(OPTION_ID, ParsePositiveIntPipe) optionId: number,
    @Body() form: AttributeOptionFormDto,
  ): Promise<AttributeDto> {
    return this.attributes.updateOption(id, optionId, form);
  }

  @Delete(':attributeId/options/:optionId')
  @ResponseMessage('Option deleted')
  @ApiOperation({ summary: 'Delete an option', description: ADMIN_NOTE })
  @idParam(ID)
  @idParam(OPTION_ID)
  @ApiOkResponse({ type: AttributeResponseDto })
  @notFoundDocs('`ATTRIBUTE_NOT_FOUND` or `ATTRIBUTE_OPTION_NOT_FOUND`.')
  @conflictDocs('`ATTRIBUTE_OPTION_IN_USE`.')
  deleteOption(
    @Param(ID, ParsePositiveIntPipe) id: number,
    @Param(OPTION_ID, ParsePositiveIntPipe) optionId: number,
  ): Promise<AttributeDto> {
    return this.attributes.deleteOption(id, optionId);
  }
}
