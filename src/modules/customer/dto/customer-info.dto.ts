import { ApiProperty } from '@nestjs/swagger';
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
  Email: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  UsernamesEnabled: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'filip.mitrovic@intelisale.com',
  })
  Username: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  GenderEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Gender: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  FirstNameEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Filip' })
  FirstName: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  FirstNameRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  LastNameEnabled: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mitrovic' })
  LastName: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  LastNameRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  DateOfBirthEnabled: boolean | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-04T17:33:00+06:00',
    description: 'ISO 8601 date-time with offset.',
  })
  DateOfBirth: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  DateOfBirthRequired: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  StreetAddressEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  StreetAddressRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Marsala Birjuzova' })
  StreetAddress: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ZipPostalCodeEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  ZipPostalCodeRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '23312' })
  ZipPostalCode: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  AreaEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  AreaRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Banatsko Novo selo' })
  Area: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  DistrictEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  DistrictRequired: boolean | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  DistrictId: number | null;

  @ApiProperty({
    type: () => [CustomerAddressOptionDto],
    nullable: true,
    description: 'Districts to choose from.',
  })
  AvailableDistrict: CustomerAddressOptionDto[] | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  CityEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  CityRequired: boolean | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  CityId: number | null;

  @ApiProperty({
    type: () => [CustomerAddressOptionDto],
    nullable: true,
    description:
      'Cities to choose from. Spelling kept for backward compatibility with existing clients.',
  })
  AvailableCitys: CustomerAddressOptionDto[] | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  PhoneEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  PhoneRequired: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: '+38169797115' })
  Phone: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  NewsletterEnabled: boolean | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  Newsletter: boolean | null;
}
