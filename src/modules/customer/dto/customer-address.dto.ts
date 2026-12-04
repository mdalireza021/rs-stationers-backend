import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';

/**
 * An address as the customer enters it. Every property may be left out or
 * null here; which ones are required is checked after trimming (blank text
 * counts as missing): FirstName, LastName, Phone, DistrictId, StreetAddress,
 * and CityId when the district has cities.
 */
export class CustomerAddressFormDto {
  @ApiProperty({ type: String, nullable: true, example: 'Jane' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  FirstName?: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  LastName?: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'jane@example.com',
    description: 'Optional.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  Email?: string | null;

  @ApiProperty({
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

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 14,
    description: 'A published district (`GET /directory/districts`).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  DistrictId?: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 6,
    description:
      'A published city of the district (`GET /directory/districts/{districtId}/cities`). Required when the district has cities.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  CityId?: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mirpur 10' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  Area?: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  StreetAddress?: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ZipPostalCode?: string | null;
}

/** Body of `POST /customer/addresses` and `PUT /customer/addresses/:addressId`. */
export class CustomerAddressRequestDto {
  @ApiProperty({ type: () => CustomerAddressFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerAddressFormDto)
  Data: CustomerAddressFormDto;
}

/** A saved address, with the names of its district and city. */
export class CustomerAddressDto {
  @ApiProperty({
    example: 1,
    minimum: 1,
    maximum: MAX_ID,
    description: 'The address id, numbered per customer.',
  })
  Id: number;

  @ApiProperty({ example: 'Jane' })
  FirstName: string;

  @ApiProperty({ example: 'Doe' })
  LastName: string;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  Email: string | null;

  @ApiProperty({ example: '+8801700000000' })
  Phone: string;

  @ApiProperty({ example: 14 })
  DistrictId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Dhaka',
    description: 'Null when the district is no longer offered.',
  })
  DistrictName: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  CityId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Mirpur',
    description: 'Null without a city, or when the city is no longer offered.',
  })
  CityName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mirpur 10' })
  Area: string | null;

  @ApiProperty({ example: 'House 12, Road 5' })
  StreetAddress: string;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  ZipPostalCode: string | null;
}

/** The customer's address book. */
export class CustomerAddressListDto {
  @ApiProperty({
    type: () => [CustomerAddressDto],
    description: 'Oldest first.',
  })
  Addresses: CustomerAddressDto[];

  @ApiProperty({
    example: 10,
    description: 'How many addresses the address book can hold.',
  })
  MaxAddresses: number;
}

/** One address in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
export class CustomerAddressResponseDto {
  @ApiProperty({ type: () => CustomerAddressDto })
  Data: CustomerAddressDto;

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
