import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminMobileDeviceDto,
  AdminMobileDevicePageDto,
  AdminMobileDevicePageResponseDto,
  AdminMobileDeviceQueryDto,
  AdminMobileDeviceResponseDto,
} from './dto/admin-mobile-device.dto.js';
import { MobileDeviceAdminService } from './mobile-device-admin.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageMobileDevices` permission.';

@ApiTags(API_TAGS.ADMIN_MOBILE_API)
@RequirePermission(Permission.ManageMobileDevices)
@Controller('admin/mobile-devices')
export class AdminMobileDeviceController {
  constructor(private readonly devices: MobileDeviceAdminService) {}

  @Get()
  @ResponseMessage('Mobile devices')
  @ApiOperation({
    summary: 'List mobile devices',
    description: `${ADMIN_NOTE} The phones registered through \`POST /appstart\`, last updated first. Filter by platform, or search by the start of the customer's email or of the FCM token.`,
  })
  @ApiOkResponse({ type: AdminMobileDevicePageResponseDto })
  list(
    @Query() query: AdminMobileDeviceQueryDto,
  ): Promise<AdminMobileDevicePageDto> {
    return this.devices.list(query);
  }

  @Get(':mobileDeviceId')
  @ResponseMessage('Mobile device')
  @ApiOperation({
    summary: 'Get a mobile device',
    description: `${ADMIN_NOTE}`,
  })
  @ApiOkResponse({ type: AdminMobileDeviceResponseDto })
  @ApiNotFoundResponse({
    description: 'There is no such device.',
    type: ApiErrorResponseDto,
  })
  get(
    @Param('mobileDeviceId', ParsePositiveIntPipe) mobileDeviceId: number,
  ): Promise<AdminMobileDeviceDto> {
    return this.devices.get(mobileDeviceId);
  }
}
