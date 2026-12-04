import { Controller, Get, UseFilters } from '@nestjs/common';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { ProductOverviewListResponseDto } from '../catalog/dto/product-overview.dto.js';
import { AppLandingSettingsResponseDto } from './dto/app-landing-settings.dto.js';
import { HomeService } from './home.service.js';

@ApiTags(API_TAGS.HOME)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// Errors use the mobile app's Data/Message/ErrorList envelope too.
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get('applandingsettings')
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get application landing page settings',
    description:
      'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Returns the settings the mobile app needs on launch: homepage sections, app versions and force-update flags, store features, and the available currencies and languages. Every property may be null.',
  })
  @ApiOkResponse({
    description: 'The application landing page settings.',
    type: AppLandingSettingsResponseDto,
  })
  getAppLandingSettings(): Promise<AppLandingSettingsResponseDto> {
    return this.homeService.getAppLandingSettings();
  }

  @Get('featuredproducts')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get the featured products',
    description:
      "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Returns the products marked to show on the home page, in the store's order, each at its lowest price.",
  })
  @ApiOkResponse({
    description: 'The featured products.',
    type: ProductOverviewListResponseDto,
  })
  getFeaturedProducts(): Promise<ProductOverviewListResponseDto> {
    return this.homeService.getFeaturedProducts();
  }
}
