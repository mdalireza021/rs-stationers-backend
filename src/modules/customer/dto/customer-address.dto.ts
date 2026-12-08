import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { ADDRESS_TYPES } from '../../directory/address.constants.js';
import { AddressModelDto } from '../../directory/dto/address-model.dto.js';

const optionalId = (description: string, example: number) =>
  ApiPropertyOptional({ type: Number, nullable: true, example, description });

/**
 * An address as the customer enters it. Every property may be left out or
 * null here; which ones are required is checked after trimming (blank text
 * counts as missing) against the store's address settings. The model's
 * read-only properties are accepted and ignored, so an app can post back the
 * model it was given.
 */
export class CustomerAddressFormDto {
  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    example: false,
    description:
      'True makes this the default address. False or left out keeps the default as it is.',
  })
  @IsOptional()
  @IsBoolean()
  IsDefaultAddress?: boolean | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    enum: ADDRESS_TYPES,
    example: 1,
    description: '1 Home (when left out), 2 Office, 3 Other.',
  })
  @IsOptional()
  @IsInt()
  AddressType?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Jane Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  FullName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'jane@example.com',
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  Email?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '+8801700000000',
    description:
      'The delivery contact: 7 to 15 digits, optionally starting with +. Spaces, `-`, `(`, `)` and `.` are removed.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  Phone?: string | null;

  @optionalId('`19` (Bangladesh), or left out.', 19)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  CountryId?: number | null;

  @optionalId('A district of `AvailableDistricts`.', 14)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  DistrictId?: number | null;

  @optionalId(
    'An area of the district (`GET /district/getareasbydistrictid`). Required when the district has areas.',
    6,
  )
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  AreaId?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'House 12, Road 5',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  StreetAddress?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1216' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ZipPostalCode?: string | null;

  // The rest of the address model, ignored when posted back.
  @Allow()
  Id?: unknown;

  @Allow()
  EmailEnabled?: unknown;

  @Allow()
  EmailRequired?: unknown;

  @Allow()
  PhoneEnabled?: unknown;

  @Allow()
  PhoneRequired?: unknown;

  @Allow()
  CountryName?: unknown;

  @Allow()
  EnableCountry?: unknown;

  @Allow()
  AvailableCountries?: unknown;

  @Allow()
  DistrictName?: unknown;

  @Allow()
  AvailableDistricts?: unknown;

  @Allow()
  AreaName?: unknown;

  @Allow()
  AvailableAreas?: unknown;

  @Allow()
  StreetAddressRequired?: unknown;

  @Allow()
  ZipPostalCodeEnabled?: unknown;

  @Allow()
  ZipPostalCodeRequired?: unknown;
}

/** Body of `POST /customer/addresses` and `PUT /customer/addresses/:addressId`. */
export class CustomerAddressRequestDto {
  @ApiProperty({ type: () => CustomerAddressFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerAddressFormDto)
  Data: CustomerAddressFormDto;
}

/** The customer's address book. */
export class CustomerAddressListDto {
  @ApiProperty({
    type: () => [AddressModelDto],
    description: 'Oldest first.',
  })
  Addresses: AddressModelDto[];

  @ApiProperty({
    example: 10,
    description: 'How many addresses the address book can hold.',
  })
  MaxAddresses: number;
}

/** One address in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
export class CustomerAddressResponseDto {
  @ApiProperty({ type: () => AddressModelDto })
  Data: AddressModelDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'The address has been added',
  })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}

/** The address book in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
export class CustomerAddressListResponseDto {
  @ApiProperty({ type: () => CustomerAddressListDto })
  Data: CustomerAddressListDto;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
