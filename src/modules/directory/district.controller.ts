import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import { AddressModelService } from './address-model.service.js';
import { AreaListResponseDto } from './dto/address-model.dto.js';
import { AreasByDistrictQueryDto } from './dto/areas-query.dto.js';

@ApiTags(API_TAGS.DIRECTORY)
// Reference data, the same for everyone: no Token is needed or checked.
@Public()
@ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('district')
export class DistrictController {
  constructor(private readonly addressModels: AddressModelService) {}

  @Get('getareasbydistrictid')
  @ApiOperation({
    summary: 'List the areas of a district for an address form',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns `AvailableAreas` for the address form when a district is chosen.',
  })
  @ApiOkResponse({
    description: "The district's areas.",
    type: AreaListResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The `deviceId` header or `districtId` is missing or invalid.',
    type: MobileErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'There is no such district, or it is not published.',
    type: MobileErrorResponseDto,
  })
  areas(@Query() query: AreasByDistrictQueryDto): Promise<AreaListResponseDto> {
    return this.addressModels.areas(query.districtId);
  }
}
