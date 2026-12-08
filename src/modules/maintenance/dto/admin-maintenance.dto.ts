import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { ShoppingCartType } from '../../shopping-cart/shopping-cart-type.js';

export const MAX_GUEST_CART_AGE_DAYS = 30;

/** Body of `POST /admin/maintenance/delete-guest-carts`. */
export class DeleteGuestCartsFormDto {
  @ApiProperty({
    minimum: 1,
    maximum: MAX_GUEST_CART_AGE_DAYS,
    example: 7,
    description:
      "Delete guests' lists not changed for this many days. Guest lists expire by themselves after 30.",
  })
  @IsInt()
  @Min(1)
  @Max(MAX_GUEST_CART_AGE_DAYS)
  olderThanDays: number;

  @ApiPropertyOptional({
    enum: ShoppingCartType,
    description:
      "Only carts or only wishlists; both when left out. Guests' coupon codes go with their carts.",
  })
  @IsOptional()
  @IsEnum(ShoppingCartType)
  shoppingCartType?: ShoppingCartType;
}

export class DeletedGuestCartsDto {
  @ApiProperty({ example: 42, description: 'Cart and wishlist lines deleted.' })
  deletedLines: number;

  @ApiProperty({
    example: 3,
    description: "Guests' applied coupon codes deleted with their carts.",
  })
  deletedCartStates: number;
}

export class DeletedGuestCartsResponseDto extends ApiSuccessResponseDto<DeletedGuestCartsDto> {
  @ApiProperty({ example: 'Guest carts deleted' })
  declare message: string;

  @ApiProperty({ type: () => DeletedGuestCartsDto })
  data: DeletedGuestCartsDto;
}

export class CollectionInfoDto {
  @ApiProperty({ example: 'orders' })
  name: string;

  @ApiProperty({ example: 1250, description: 'Estimated.' })
  documents: number;
}

export class DatabaseInfoDto {
  @ApiProperty({ example: '8.0.4' })
  mongoVersion: string;

  @ApiProperty({
    example: true,
    description: 'Whether MongoDB runs as a replica set, which orders need.',
  })
  replicaSet: boolean;

  @ApiProperty({ type: () => [CollectionInfoDto] })
  collections: CollectionInfoDto[];
}

/** Which optional features are set up. Never their values. */
export class ConfiguredFeaturesDto {
  @ApiProperty({ example: true, description: 'SMTP is set: emails are sent.' })
  email: boolean;

  @ApiProperty({
    example: true,
    description: 'WEBSITE_URL is set: password recovery links work.',
  })
  websiteUrl: boolean;

  @ApiProperty({ example: false })
  storeOwnerEmail: boolean;

  @ApiProperty({
    example: true,
    description: 'CRON_SECRET is set: scheduled jobs run.',
  })
  cronJobs: boolean;

  @ApiProperty({ example: true, description: 'CLOUDINARY_URL is set.' })
  pictureUploads: boolean;

  @ApiProperty({ example: true })
  swagger: boolean;

  @ApiProperty({ example: true })
  rateLimit: boolean;
}

/** What the app runs on, as nopCommerce's system information. */
export class SystemInfoDto {
  @ApiProperty({ example: 'Rs Stationers' })
  application: string;

  @ApiProperty({ example: 'production' })
  environment: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'production',
    description: "Vercel's environment; null off Vercel.",
  })
  vercelEnv: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'sin1' })
  region: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'a1b2c3d',
    description: 'The deployed commit, on Vercel.',
  })
  commit: string | null;

  @ApiProperty({ example: 'v22.19.0' })
  nodeVersion: string;

  @ApiProperty({ example: '9.13.2' })
  mongooseVersion: string;

  @ApiProperty({ example: 'linux x64' })
  platform: string;

  @ApiProperty({
    example: 3600,
    description:
      'Seconds this instance has run; serverless instances come and go.',
  })
  uptimeSeconds: number;

  @ApiProperty({ example: 120, description: 'Memory this instance uses.' })
  memoryMb: number;

  @ApiProperty({ type: Date, example: '2026-12-05T12:30:00.000Z' })
  serverTimeUtc: Date;

  @ApiProperty({
    example: '2026-12-05 18:30:00',
    description:
      'The same time in Dhaka, where dates in filters and reports fall.',
  })
  serverTimeDhaka: string;

  @ApiProperty({ type: () => DatabaseInfoDto })
  database: DatabaseInfoDto;

  @ApiProperty({ type: () => ConfiguredFeaturesDto })
  features: ConfiguredFeaturesDto;
}

export class SystemInfoResponseDto extends ApiSuccessResponseDto<SystemInfoDto> {
  @ApiProperty({ example: 'System information' })
  declare message: string;

  @ApiProperty({ type: () => SystemInfoDto })
  data: SystemInfoDto;
}
