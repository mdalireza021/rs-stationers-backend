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
  AdminAppLandingSettingsDto,
  AdminAppLandingSettingsResponseDto,
} from './dto/app-landing-settings.dto.js';
import { SettingsService } from './settings.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageMobileApiConfiguration` permission.';

/** The mobile app's configuration, as the admin's Mobile API settings. */
@ApiTags(API_TAGS.ADMIN_MOBILE_API)
@RequirePermission(Permission.ManageMobileApiConfiguration)
@Controller('admin/settings/app-landing')
export class AdminAppLandingController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ResponseMessage('App landing settings')
  @ApiOperation({
    summary: 'Get app landing settings',
    description: `${ADMIN_NOTE} What the mobile app shows on launch: home page sections, the slider, app versions and store links. Settings never saved have their default values.`,
  })
  @ApiOkResponse({
    description: 'The app landing settings in effect.',
    type: AdminAppLandingSettingsResponseDto,
  })
  get(): Promise<AdminAppLandingSettingsDto> {
    return this.settingsService.getAppLandingSettings();
  }

  @Put()
  @ResponseMessage('App landing settings saved')
  @ApiOperation({
    summary: 'Replace app landing settings',
    description: `${ADMIN_NOTE} Send every setting of the group; settings of other groups stay as they are. The change applies to the next request on every server: \`GET /home/applandingsettings\` returns them to the app. Returns the saved settings.`,
  })
  @ApiOkResponse({
    description: 'The saved app landing settings.',
    type: AdminAppLandingSettingsResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header is missing or invalid, or the body failed validation. `errors` names each problem.',
    type: ApiErrorResponseDto,
  })
  update(
    @Body() settings: AdminAppLandingSettingsDto,
  ): Promise<AdminAppLandingSettingsDto> {
    return this.settingsService.updateAppLandingSettings(settings);
  }
}
