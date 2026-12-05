import {
  applyDecorators,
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
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import {
  AdminEmptyResponseDto,
  ApiErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { DirectoryAdminService } from './directory-admin.service.js';
import {
  AdminCityDto,
  AdminCityListResponseDto,
  AdminCityResponseDto,
  AdminDistrictDetailsDto,
  AdminDistrictListQueryDto,
  AdminDistrictPageDto,
  AdminDistrictPageResponseDto,
  AdminDistrictResponseDto,
  PlaceFormDto,
} from './dto/admin-directory.dto.js';

const DISTRICT_ID = 'districtId';
const CITY_ID = 'cityId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageDirectory` permission.';
const DELETE_RULES =
  'Only an unpublished place can be deleted, and only once no shipping rate, customer profile or address book address uses it (a district must also have no cities). Otherwise keep it unpublished: customers can no longer choose it, and saved addresses keep their ids.';

const idParam = (name: string, example: number) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example,
  });

const notFoundDocs = (what: string) =>
  ApiNotFoundResponse({
    description: `There is no such ${what}.`,
    type: ApiErrorResponseDto,
  });

const WRITE_DOCS = applyDecorators(
  ApiBadRequestResponse({
    description:
      'The headers or the body are invalid. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  }),
  ApiConflictResponse({
    description:
      'Another district, or another city of the district, has the name (ignoring case).',
    type: ApiErrorResponseDto,
  }),
);

const DELETE_CONFLICT_DOCS = ApiConflictResponse({
  description:
    'The place is published or in use; `errors` says what uses it. Nothing was deleted.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_DIRECTORY)
@RequirePermission(Permission.ManageDirectory)
@Controller('admin/directory')
export class AdminDirectoryController {
  constructor(private readonly directory: DirectoryAdminService) {}

  @Get('districts')
  @ResponseMessage('Districts')
  @ApiOperation({
    summary: 'List districts',
    description: `${ADMIN_NOTE} A page of districts, published or not, in display order then by name, with their number of cities.`,
  })
  @ApiOkResponse({ type: AdminDistrictPageResponseDto })
  listDistricts(
    @Query() query: AdminDistrictListQueryDto,
  ): Promise<AdminDistrictPageDto> {
    return this.directory.listDistricts(query);
  }

  @Get('districts/:districtId')
  @ResponseMessage('District')
  @ApiOperation({
    summary: 'Get a district',
    description: `${ADMIN_NOTE} With every city, published or not.`,
  })
  @idParam(DISTRICT_ID, 14)
  @ApiOkResponse({ type: AdminDistrictResponseDto })
  @notFoundDocs('district')
  getDistrict(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
  ): Promise<AdminDistrictDetailsDto> {
    return this.directory.getDistrict(districtId);
  }

  @Post('districts')
  @ResponseMessage('District created')
  @ApiOperation({ summary: 'Create a district', description: ADMIN_NOTE })
  @ApiCreatedResponse({ type: AdminDistrictResponseDto })
  @WRITE_DOCS
  createDistrict(@Body() form: PlaceFormDto): Promise<AdminDistrictDetailsDto> {
    return this.directory.createDistrict(form);
  }

  @Put('districts/:districtId')
  @ResponseMessage('District saved')
  @ApiOperation({
    summary: 'Replace a district',
    description: `${ADMIN_NOTE} Anything left out takes its default. Unpublishing a district hides it, but not its cities' ids from saved addresses.`,
  })
  @idParam(DISTRICT_ID, 14)
  @ApiOkResponse({ type: AdminDistrictResponseDto })
  @WRITE_DOCS
  @notFoundDocs('district')
  updateDistrict(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
    @Body() form: PlaceFormDto,
  ): Promise<AdminDistrictDetailsDto> {
    return this.directory.updateDistrict(districtId, form);
  }

  @Delete('districts/:districtId')
  @ResponseMessage('District deleted')
  @ApiOperation({
    summary: 'Delete a district',
    description: `${ADMIN_NOTE} ${DELETE_RULES}`,
  })
  @idParam(DISTRICT_ID, 14)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs('district')
  @DELETE_CONFLICT_DOCS
  async deleteDistrict(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
  ): Promise<null> {
    await this.directory.deleteDistrict(districtId);
    return null;
  }

  @Get('districts/:districtId/cities')
  @ResponseMessage('Cities')
  @ApiOperation({
    summary: 'List the cities of a district',
    description: `${ADMIN_NOTE} Every city, published or not, in display order then by name.`,
  })
  @idParam(DISTRICT_ID, 14)
  @ApiOkResponse({ type: AdminCityListResponseDto })
  @notFoundDocs('district')
  listCities(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
  ): Promise<AdminCityDto[]> {
    return this.directory.listCities(districtId);
  }

  @Post('districts/:districtId/cities')
  @ResponseMessage('City created')
  @ApiOperation({
    summary: 'Create a city in a district',
    description: ADMIN_NOTE,
  })
  @idParam(DISTRICT_ID, 14)
  @ApiCreatedResponse({ type: AdminCityResponseDto })
  @WRITE_DOCS
  @notFoundDocs('district')
  createCity(
    @Param(DISTRICT_ID, ParsePositiveIntPipe) districtId: number,
    @Body() form: PlaceFormDto,
  ): Promise<AdminCityDto> {
    return this.directory.createCity(districtId, form);
  }

  @Get('cities/:cityId')
  @ResponseMessage('City')
  @ApiOperation({ summary: 'Get a city', description: ADMIN_NOTE })
  @idParam(CITY_ID, 6)
  @ApiOkResponse({ type: AdminCityResponseDto })
  @notFoundDocs('city')
  getCity(
    @Param(CITY_ID, ParsePositiveIntPipe) cityId: number,
  ): Promise<AdminCityDto> {
    return this.directory.getCity(cityId);
  }

  @Put('cities/:cityId')
  @ResponseMessage('City saved')
  @ApiOperation({
    summary: 'Replace a city',
    description: `${ADMIN_NOTE} Anything left out takes its default; a city stays in its district.`,
  })
  @idParam(CITY_ID, 6)
  @ApiOkResponse({ type: AdminCityResponseDto })
  @WRITE_DOCS
  @notFoundDocs('city')
  updateCity(
    @Param(CITY_ID, ParsePositiveIntPipe) cityId: number,
    @Body() form: PlaceFormDto,
  ): Promise<AdminCityDto> {
    return this.directory.updateCity(cityId, form);
  }

  @Delete('cities/:cityId')
  @ResponseMessage('City deleted')
  @ApiOperation({
    summary: 'Delete a city',
    description: `${ADMIN_NOTE} ${DELETE_RULES}`,
  })
  @idParam(CITY_ID, 6)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @notFoundDocs('city')
  @DELETE_CONFLICT_DOCS
  async deleteCity(
    @Param(CITY_ID, ParsePositiveIntPipe) cityId: number,
  ): Promise<null> {
    await this.directory.deleteCity(cityId);
    return null;
  }
}
