import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  StoreSettingsDto,
  StoreSettingsResponseDto,
} from './dto/store-settings.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags(API_TAGS.ADMIN_SETTINGS)
@RequirePermission(Permission.ManageSettings)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ResponseMessage('Store settings')
  @ApiOperation({
    summary: 'Get store settings',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageSettings` permission. Returns every store setting; settings never saved have their default values.',
  })
  @ApiOkResponse({
    description: 'The store settings in effect.',
    type: StoreSettingsResponseDto,
  })
  get(): Promise<StoreSettingsDto> {
    return this.settingsService.getStoreSettings();
  }

  @Put()
  @ResponseMessage('Store settings saved')
  @ApiOperation({
    summary: 'Replace store settings',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageSettings` permission. Send every setting; the change applies to the next request on every server. Returns the saved settings.',
  })
  @ApiOkResponse({
    description: 'The saved store settings.',
    type: StoreSettingsResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header is missing or invalid, or the body failed validation. `errors` names each problem.',
    type: ApiErrorResponseDto,
  })
  update(@Body() settings: StoreSettingsDto): Promise<StoreSettingsDto> {
    return this.settingsService.updateStoreSettings(settings);
  }
}
