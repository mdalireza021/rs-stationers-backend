import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, MaxLength } from 'class-validator';
import { unlessNull } from '../../../common/validators/nullable.validator.js';

/**
 * One entry of a dropdown list (`AvailableDistrict`, `AvailableCitys`).
 * Mirrors the select-list item shape the mobile app expects.
 */
export class CustomerAddressOptionDto {
  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  Disabled: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Option group name, if the list is grouped.',
  })
  @unlessNull()
  @IsString()
  @MaxLength(255)
  Group: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  Selected: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Dhaka' })
  @unlessNull()
  @IsString()
  @MaxLength(255)
  Text: string | null;

  @ApiProperty({ type: String, nullable: true, example: '0' })
  @unlessNull()
  @IsString()
  @MaxLength(255)
  Value: string | null;
}
