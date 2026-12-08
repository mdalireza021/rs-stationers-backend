import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import type { StorefrontSettings } from '../setting-groups.js';

const MAX_RETURN_POLICY_LENGTH = 200;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * What the storefront offers: the body of `PUT /admin/settings/storefront`,
 * where every setting must be present, and the data of both routes.
 */
export class StorefrontSettingsDto implements StorefrontSettings {
  @ApiProperty({
    example: true,
    description:
      'Whether customers can use the shopping cart. Off, nothing can be added to the cart or bought, and product pages disable the buy button.',
  })
  @IsBoolean()
  shoppingCartEnabled: boolean;

  @ApiProperty({
    example: true,
    description: 'Whether customers can add products to their wishlist.',
  })
  @IsBoolean()
  wishlistEnabled: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: MAX_RETURN_POLICY_LENGTH,
    example: '7-day easy return',
    description:
      'The short return policy shown on every product page. null hides it.',
  })
  @Transform(trim)
  @unlessNull()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_RETURN_POLICY_LENGTH)
  returnPolicy: string | null;

  @ApiProperty({
    example: false,
    description:
      'While true, checkout answers 503 "The store is closed"; browsing, the cart and the wishlist still work. Sent to the apps as `StoreClosed`.',
  })
  @IsBoolean()
  storeClosed: boolean;
}

export class StorefrontSettingsResponseDto extends ApiSuccessResponseDto<StorefrontSettingsDto> {
  @ApiProperty({ example: 'Storefront settings' })
  declare message: string;

  @ApiProperty({ type: () => StorefrontSettingsDto })
  data: StorefrontSettingsDto;
}
