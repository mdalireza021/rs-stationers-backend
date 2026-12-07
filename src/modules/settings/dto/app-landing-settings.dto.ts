import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import type { AppLandingSettings } from '../setting-groups.js';

const MAX_URL_LENGTH = 2000;
const VERSION = /^\d{1,4}(\.\d{1,4}){0,3}$/;
const COUNTRY_CODE = /^(|\+\d{1,4}|[A-Z]{2})$/;
const HTTPS_URL = { protocols: ['https'], require_protocol: true };

/** An https URL, or '' for none. */
function OptionalHttpsUrl(): PropertyDecorator {
  return (target, key) => {
    ValidateIf((_object, value) => value !== '')(target, key);
    IsString()(target, key);
    IsUrl(HTTPS_URL, { message: `${String(key)} must be an https URL or ''` })(
      target,
      key,
    );
    MaxLength(MAX_URL_LENGTH)(target, key);
  };
}

/**
 * What the mobile app shows on launch: the body of
 * `PUT /admin/settings/app-landing`, where every setting must be present,
 * and the data of both routes. `GET /home/applandingsettings` sends these to
 * the app with its own property names.
 */
export class AdminAppLandingSettingsDto implements AppLandingSettings {
  @ApiProperty({ example: true })
  @IsBoolean()
  showHomepageSlider: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  sliderAutoPlay: boolean;

  @ApiProperty({
    minimum: 1,
    maximum: 60,
    example: 5,
    description: 'Seconds between slides.',
  })
  @IsInt()
  @Min(1)
  @Max(60)
  sliderAutoPlayTimeout: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  showFeaturedProducts: boolean;

  @ApiProperty({ example: false })
  @IsBoolean()
  showBestsellersOnHomepage: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  showHomepageCategoryProducts: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  showManufacturers: boolean;

  @ApiProperty({
    example: '5.0.0',
    description: 'Latest Android app version: 1 to 4 numbers joined by dots.',
  })
  @IsString()
  @Matches(VERSION, { message: 'androidVersion must look like 5.0.0' })
  androidVersion: string;

  @ApiProperty({
    example: false,
    description:
      'Whether older Android apps must update. Sent to the app as `AndriodForceUpdate`.',
  })
  @IsBoolean()
  androidForceUpdate: boolean;

  @ApiProperty({
    example: '',
    maxLength: MAX_URL_LENGTH,
    description: "An https URL, or '' for none.",
  })
  @OptionalHttpsUrl()
  playStoreUrl: string;

  @ApiProperty({
    example: '1.0.0',
    description: 'Latest iOS app version: 1 to 4 numbers joined by dots.',
  })
  @IsString()
  @Matches(VERSION, { message: 'iosVersion must look like 1.0.0' })
  iosVersion: string;

  @ApiProperty({
    example: true,
    description: 'Whether older iOS apps must update.',
  })
  @IsBoolean()
  iosForceUpdate: boolean;

  @ApiProperty({
    example: '',
    maxLength: MAX_URL_LENGTH,
    description: "An https URL, or '' for none.",
  })
  @OptionalHttpsUrl()
  appStoreUrl: string;

  @ApiProperty({
    example: 'https://res.cloudinary.com/rs/image/upload/logo.png',
    maxLength: MAX_URL_LENGTH,
    description:
      "An https URL, e.g. from `POST /admin/pictures`, or '' for the app's built-in logo.",
  })
  @OptionalHttpsUrl()
  logoUrl: string;

  @ApiProperty({
    example: '+880',
    description:
      "A dial code like `+880`, two capital letters like `BD`, or '' for none.",
  })
  @IsString()
  @Matches(COUNTRY_CODE, {
    message: "countryCode must look like +880 or BD, or be ''",
  })
  countryCode: string;
}

export class AdminAppLandingSettingsResponseDto extends ApiSuccessResponseDto<AdminAppLandingSettingsDto> {
  @ApiProperty({ example: 'App landing settings' })
  declare message: string;

  @ApiProperty({ type: () => AdminAppLandingSettingsDto })
  data: AdminAppLandingSettingsDto;
}
