import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import { CustomerAddressOptionDto } from './customer-address-option.dto.js';

/**
 * The signed-in customer's profile, plus the store settings that say which
 * registration fields are shown (`*Enabled`) and mandatory (`*Required`).
 * Property names (including `AvailableCitys`) are part of the client contract.
 */
export class CustomerInfoDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'filip.mitrovic@intelisale.com',
  })
  @unlessNull()
  @IsString()
  @MaxLength(254)
  Email: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  GenderEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  @unlessNull()
  @IsString()
  @MaxLength(32)
  Gender: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  FirstNameEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Filip' })
  @unlessNull()
  @IsString()
  @MaxLength(100)
  FirstName: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  FirstNameRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  LastNameEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mitrovic' })
  @unlessNull()
  @IsString()
  @MaxLength(100)
  LastName: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  LastNameRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  DateOfBirthEnabled: boolean | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-04T17:33:00+06:00',
    description: 'ISO 8601 date-time with offset.',
  })
  @unlessNull()
  @IsString()
  @MaxLength(40)
  DateOfBirth: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  DateOfBirthRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  StreetAddressEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  StreetAddressRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Marsala Birjuzova' })
  @unlessNull()
  @IsString()
  @MaxLength(255)
  StreetAddress: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  ZipPostalCodeEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  ZipPostalCodeRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '23312' })
  @unlessNull()
  @IsString()
  @MaxLength(20)
  ZipPostalCode: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  AreaEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  AreaRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Banatsko Novo selo' })
  @unlessNull()
  @IsString()
  @MaxLength(100)
  Area: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  DistrictEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  DistrictRequired: boolean | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  @unlessNull()
  @IsInt()
  DistrictId: number | null;

  @ApiProperty({
    type: () => [CustomerAddressOptionDto],
    nullable: true,
    description: 'Districts to choose from.',
  })
  @unlessNull()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CustomerAddressOptionDto)
  AvailableDistrict: CustomerAddressOptionDto[] | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  CityEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  CityRequired: boolean | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  @unlessNull()
  @IsInt()
  CityId: number | null;

  @ApiProperty({
    type: () => [CustomerAddressOptionDto],
    nullable: true,
    description:
      'Cities to choose from. Spelling kept for backward compatibility with existing clients.',
  })
  @unlessNull()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CustomerAddressOptionDto)
  AvailableCitys: CustomerAddressOptionDto[] | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  PhoneEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  PhoneRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '+38169797115' })
  @unlessNull()
  @IsString()
  @MaxLength(32)
  Phone: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  NewsletterEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  @unlessNull()
  @IsBoolean()
  Newsletter: boolean | null;
}
