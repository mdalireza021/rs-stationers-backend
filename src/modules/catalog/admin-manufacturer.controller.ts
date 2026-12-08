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
import { AdminEmptyResponseDto } from './dto/admin/admin-common.dto.js';
import {
  AdminManufacturerDto,
  AdminManufacturerListResponseDto,
  AdminManufacturerResponseDto,
  ManufacturerFormDto,
} from './dto/admin/admin-manufacturer.dto.js';
import { ManufacturerAdminService } from './manufacturer-admin.service.js';

const MANUFACTURER_ID = 'manufacturerId';

@ApiTags(API_TAGS.ADMIN_MANUFACTURERS)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/manufacturers')
export class AdminManufacturerController {
  constructor(private readonly manufacturers: ManufacturerAdminService) {}

  @Get()
  @ResponseMessage('Manufacturers')
  @ApiOperation({
    summary: 'List brands',
    description: `${ADMIN_NOTE} Returns every brand that is not deleted, published or not, in display order.`,
  })
  @ApiOkResponse({ type: AdminManufacturerListResponseDto })
  list(): Promise<AdminManufacturerDto[]> {
    return this.manufacturers.list();
  }

  @Get(':manufacturerId')
  @ResponseMessage('Manufacturer')
  @ApiOperation({ summary: 'Get a brand', description: ADMIN_NOTE })
  @ApiIdParam(MANUFACTURER_ID, 6)
  @ApiOkResponse({ type: AdminManufacturerResponseDto })
  @ApiNotFound('brand')
  get(
    @Param(MANUFACTURER_ID, ParsePositiveIntPipe) manufacturerId: number,
  ): Promise<AdminManufacturerDto> {
    return this.manufacturers.get(manufacturerId);
  }

  @Post()
  @ResponseMessage('Manufacturer created')
  @ApiOperation({
    summary: 'Create a brand',
    description: `${ADMIN_NOTE} The seName is made from the name when left out.`,
  })
  @ApiCreatedResponse({ type: AdminManufacturerResponseDto })
  @ApiWriteErrors('brand')
  create(@Body() form: ManufacturerFormDto): Promise<AdminManufacturerDto> {
    return this.manufacturers.create(form);
  }

  @Put(':manufacturerId')
  @ResponseMessage('Manufacturer saved')
  @ApiOperation({
    summary: 'Replace a brand',
    description: `${ADMIN_NOTE} Anything left out takes its default.`,
  })
  @ApiIdParam(MANUFACTURER_ID, 6)
  @ApiOkResponse({ type: AdminManufacturerResponseDto })
  @ApiWriteErrors('brand')
  @ApiNotFound('brand')
  update(
    @Param(MANUFACTURER_ID, ParsePositiveIntPipe) manufacturerId: number,
    @Body() form: ManufacturerFormDto,
  ): Promise<AdminManufacturerDto> {
    return this.manufacturers.update(manufacturerId, form);
  }

  @Delete(':manufacturerId')
  @ResponseMessage('Manufacturer deleted')
  @ApiOperation({
    summary: 'Delete a brand',
    description: `${ADMIN_NOTE} A soft delete: the brand leaves the store and the admin lists, and products no longer list it.`,
  })
  @ApiIdParam(MANUFACTURER_ID, 6)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @ApiNotFound('brand')
  async delete(
    @Param(MANUFACTURER_ID, ParsePositiveIntPipe) manufacturerId: number,
  ): Promise<null> {
    await this.manufacturers.delete(manufacturerId);
    return null;
  }
}
