import { ApiProperty } from '@nestjs/swagger';

/**
 * One entry of a dropdown list (`AvailableDistrict`, `AvailableCitys`).
 * Mirrors the select-list item shape the mobile app expects.
 */
export class CustomerAddressOptionDto {
  @ApiProperty({ type: Boolean, nullable: true, example: false })
  Disabled: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Option group name, if the list is grouped.',
  })
  Group: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  Selected: boolean | null;

  @ApiProperty({ type: String, nullable: true, example: 'Dhaka' })
  Text: string | null;

  @ApiProperty({ type: String, nullable: true, example: '0' })
  Value: string | null;
}
