import { Controller, Get, UseFilters } from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { ProductOverviewListResponseDto } from '../catalog/dto/product-overview.dto.js';
import { AppLandingSettingsResponseDto } from './dto/app-landing-settings.dto.js';
import { HomeSlidersResponseDto } from './dto/home-slider.dto.js';
import { HomeSliderService } from './home-slider.service.js';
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
  constructor(
    private readonly homeService: HomeService,
    private readonly sliders: HomeSliderService,
  ) {}

  @Get('applandingsettings')
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get application landing page settings',
    description:
      "Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Returns the settings the mobile app needs on launch: homepage sections, app versions and force-update flags, country code, store features, the number of items in the caller's shopping cart and wishlist (the customer's with a `Token`, otherwise the guest's of the `deviceId`), and the available currencies and languages. Every property may be null.",
  })
  @ApiOkResponse({
    description: 'The application landing page settings.',
    type: AppLandingSettingsResponseDto,
  })
  getAppLandingSettings(
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<AppLandingSettingsResponseDto> {
    return this.homeService.getAppLandingSettings(session, client);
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

  @Get('sliders')
  @SkipResponseWrap()
  @ApiOperation({
    summary: 'Get the home page slider',
    description:
      'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid. Returns whether the slider shows and how fast (app landing settings), and at most 20 published slides showing now, in display order, each with where it leads. A slide leading to a hidden product, category, brand or topic is left out.',
  })
  @ApiOkResponse({
    description: 'The slider and its slides.',
    type: HomeSlidersResponseDto,
  })
  getSliders(): Promise<HomeSlidersResponseDto> {
    return this.sliders.showing();
  }
}
