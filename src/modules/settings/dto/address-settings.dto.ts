import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import {
  type AddressSettings,
  MAX_ADDRESSES_PER_CUSTOMER_LIMIT,
} from '../setting-groups.js';

const flag = (description: string, example: boolean) =>
  ApiProperty({ example, description });

/**
 * The address form settings: the body of `PUT /admin/settings/address`, where
 * every setting must be present, and the data of both routes.
 */
export class AddressSettingsDto implements AddressSettings {
  @flag('Whether addresses have an email.', true)
  @IsBoolean()
  addressEmailEnabled: boolean;

  @flag('Whether a shown email must be filled in.', false)
  @IsBoolean()
  addressEmailRequired: boolean;

  @flag('Whether addresses have a phone number.', true)
  @IsBoolean()
  addressPhoneEnabled: boolean;

  @flag('Whether a shown phone number must be filled in.', true)
  @IsBoolean()
  addressPhoneRequired: boolean;

  @flag('Whether address forms show the country.', true)
  @IsBoolean()
  addressCountryEnabled: boolean;

  @flag('Whether addresses have a zip or postal code.', true)
  @IsBoolean()
  addressZipEnabled: boolean;

  @flag('Whether a shown zip or postal code must be filled in.', false)
  @IsBoolean()
  addressZipRequired: boolean;

  @flag('Whether the street address must be filled in.', true)
  @IsBoolean()
  addressStreetRequired: boolean;

  @ApiProperty({
    example: 10,
    minimum: 1,
    maximum: MAX_ADDRESSES_PER_CUSTOMER_LIMIT,
    description: 'Most addresses a customer can keep.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_ADDRESSES_PER_CUSTOMER_LIMIT)
  addressMaxPerCustomer: number;
}

export class AddressSettingsResponseDto extends ApiSuccessResponseDto<AddressSettingsDto> {
  @ApiProperty({ example: 'Address settings' })
  declare message: string;

  @ApiProperty({ type: () => AddressSettingsDto })
  data: AddressSettingsDto;
}
