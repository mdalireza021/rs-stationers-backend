import { ApiProperty } from '@nestjs/swagger';
import { CurrencyNavSelectorDto } from './currency-nav-selector.dto.js';
import { LanguageNavSelectorDto } from './language-nav-selector.dto.js';

/**
 * Settings the mobile app reads on launch. Property names (including the
 * `AndriodForceUpdate` spelling) are part of the client contract.
 */
export class AppLandingSettingsDto {
  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ShowHomepageSlider: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ShowFeaturedProducts: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  SliderAutoPlay: boolean | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description: 'Seconds between slides.',
  })
  SliderAutoPlayTimeout: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  ShowBestsellersOnHomepage: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ShowHomepageCategoryProducts: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ShowManufacturers: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  Rtl: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '5.0.0' })
  AndroidVersion: string | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    example: false,
    description:
      'Spelling kept for backward compatibility with existing clients.',
  })
  AndriodForceUpdate: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  PlayStoreUrl: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1.0.0' })
  IOSVersion: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  IOSForceUpdate: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  AppStoreUrl: string | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  LogoUrl: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  TotalShoppingCartProducts: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  TotalWishListProducts: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  AllowCustomersToUploadAvatars: boolean | null;

  @ApiProperty({ type: Number, nullable: true, example: 20000 })
  AvatarMaximumSizeBytes: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  StoreClosed: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  AllowCustomersToDeleteAccount: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  WishlistEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ShoppingCartEnabled: boolean | null;

  @ApiProperty({ type: () => CurrencyNavSelectorDto, nullable: true })
  CurrencyNavSelector: CurrencyNavSelectorDto | null;

  @ApiProperty({ type: () => LanguageNavSelectorDto, nullable: true })
  LanguageNavSelector: LanguageNavSelectorDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  CountryCode: string | null;
}

/**
 * Body of `GET /home/applandingsettings`. The mobile app expects this
 * `Data` / `Message` / `ErrorList` envelope instead of the API's standard
 * success envelope, so the route skips `ResponseTransformInterceptor`.
 */
export class AppLandingSettingsResponseDto {
  @ApiProperty({ type: () => AppLandingSettingsDto, nullable: true })
  Data: AppLandingSettingsDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    nullable: true,
    example: [''],
  })
  ErrorList: (string | null)[] | null;
}
