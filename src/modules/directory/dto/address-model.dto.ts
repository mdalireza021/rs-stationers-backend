import { ApiProperty } from '@nestjs/swagger';
import { CustomerAddressOptionDto } from '../../customer/dto/customer-address-option.dto.js';
import { ADDRESS_TYPES, AddressType } from '../address.constants.js';

const optionList = (description: string) =>
  ApiProperty({ type: () => [CustomerAddressOptionDto], description });

/**
 * An address with everything its form needs, as nopCommerce's address model:
 * the values, which fields the store shows and requires, and the dropdown
 * lists. Each list starts with a "Select" entry of value `0`.
 */
export class AddressModelDto {
  @ApiProperty({
    example: 1,
    description: 'The address id, numbered per customer; 0 in a blank form.',
  })
  Id: number;

  @ApiProperty({
    example: true,
    description: 'One saved address of a customer is the default.',
  })
  IsDefaultAddress: boolean;

  @ApiProperty({
    enum: ADDRESS_TYPES,
    example: AddressType.Home,
    description: '1 Home, 2 Office, 3 Other.',
  })
  AddressType: AddressType;

  @ApiProperty({ type: String, nullable: true, example: 'Jane Doe' })
  FullName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  Email: string | null;

  @ApiProperty({ example: true })
  EmailEnabled: boolean;

  @ApiProperty({ example: false })
  EmailRequired: boolean;

  @ApiProperty({ type: String, nullable: true, example: '+8801700000000' })
  Phone: string | null;

  @ApiProperty({ example: true })
  PhoneEnabled: boolean;

  @ApiProperty({ example: true })
  PhoneRequired: boolean;

  @ApiProperty({ example: 19 })
  CountryId: number;

  @ApiProperty({ example: 'Bangladesh' })
  CountryName: string;

  @ApiProperty({ example: true, description: 'Whether to show the country.' })
  EnableCountry: boolean;

  @optionList('The countries the store delivers to.')
  AvailableCountries: CustomerAddressOptionDto[];

  @ApiProperty({ type: Number, nullable: true, example: 14 })
  DistrictId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Dhaka',
    description: 'Null without a district, or when it is no longer offered.',
  })
  DistrictName: string | null;

  @optionList('Every district that can be chosen.')
  AvailableDistricts: CustomerAddressOptionDto[];

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  AreaId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Mirpur',
    description: 'Null without an area, or when it is no longer offered.',
  })
  AreaName: string | null;

  @optionList(
    'The areas of the chosen district (`GET /district/getareasbydistrictid`); only the "Select Area" entry without one.',
  )
  AvailableAreas: CustomerAddressOptionDto[];

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  StreetAddress: string | null;

  @ApiProperty({ example: true })
  StreetAddressRequired: boolean;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  ZipPostalCode: string | null;

  @ApiProperty({ example: true })
  ZipPostalCodeEnabled: boolean;

  @ApiProperty({ example: false })
  ZipPostalCodeRequired: boolean;
}

/** A blank address form in the mobile app's envelope. */
export class AddressFormResponseDto {
  @ApiProperty({ type: () => AddressModelDto })
  Data: AddressModelDto;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}

export class AreaListDto {
  @optionList('The "Select Area" entry, then the areas of the district.')
  AvailableAreas: CustomerAddressOptionDto[];
}

/** The areas of a district in the mobile app's envelope. */
export class AreaListResponseDto {
  @ApiProperty({ type: () => AreaListDto })
  Data: AreaListDto;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
