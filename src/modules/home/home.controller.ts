import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { AppLandingSettingsResponseDto } from './dto/app-landing-settings.dto.js';
import { HomeService } from './home.service.js';

@ApiTags(API_TAGS.HOME)
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get('applandingsettings')
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get application landing page settings',
    description:
      'Public. Returns the settings the mobile app needs on launch: homepage sections, app versions and force-update flags, store features, and the available currencies and languages. Every property may be null.',
  })
  @ApiOkResponse({
    description: 'The application landing page settings.',
    type: AppLandingSettingsResponseDto,
  })
  getAppLandingSettings(): Promise<AppLandingSettingsResponseDto> {
    return this.homeService.getAppLandingSettings();
  }
}
