import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import { AddressModelService } from './address-model.service.js';
import { DirectoryService } from './directory.service.js';
import { AddressFormResponseDto } from './dto/address-model.dto.js';
import { DirectoryListResponseDto } from './dto/directory-list.dto.js';

@ApiTags(API_TAGS.DIRECTORY)
// Reference data, the same for everyone: no Token is needed or checked.
@Public()
@ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@ApiBadRequestResponse({
  description: 'The `deviceId` header or the district id is invalid.',
  type: MobileErrorResponseDto,
})
@Controller('directory')
export class DirectoryController {
  constructor(
    private readonly directoryService: DirectoryService,
    private readonly addressModels: AddressModelService,
  ) {}

  @Get('addressform')
  @ApiOperation({
    summary: 'Get a blank address form',
    description:
      'Requires the `deviceId` header; no `Token` is needed, so guests can check out. Returns an empty address model with the countries, the districts and which fields the store shows and requires.',
  })
  @ApiOkResponse({
    description: 'The blank form.',
    type: AddressFormResponseDto,
  })
  addressForm(): Promise<AddressFormResponseDto> {
    return this.addressModels.blankForm();
  }

  @Get('districts')
  @ApiOperation({
    summary: 'List districts',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns every district customers can choose for an address, in display order.',
  })
  @ApiOkResponse({
    description: 'The districts.',
    type: DirectoryListResponseDto,
  })
  listDistricts(): Promise<DirectoryListResponseDto> {
    return this.directoryService.listDistricts();
  }

  @Get('districts/:districtId/cities')
  @ApiOperation({
    summary: 'List the cities of a district',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns the cities and areas customers can choose in the district, in display order. The list may be empty.',
  })
  @ApiParam({
    name: 'districtId',
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 14,
    description: 'The district id.',
  })
  @ApiOkResponse({
    description: "The district's cities.",
    type: DirectoryListResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'There is no such district, or it is not published.',
    type: MobileErrorResponseDto,
  })
  listCities(
    @Param('districtId', ParsePositiveIntPipe) districtId: number,
  ): Promise<DirectoryListResponseDto> {
    return this.directoryService.listCities(districtId);
  }
}
