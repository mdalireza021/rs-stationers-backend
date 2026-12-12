import { ApiProperty } from '@nestjs/swagger';
import { StorefrontProductPageDto } from './response.dto.js';

export class StorefrontWidgetZoneDto {
  @ApiProperty({ type: Number, example: 1 })
  ZoneId: number;

  @ApiProperty({ type: String, example: 'Featured products' })
  Name: string;

  @ApiProperty({
    type: String,
    example: 'featured-products',
    description: 'The key to ask for the zone`s products by.',
  })
  SystemName: string;

  @ApiProperty({ type: String, nullable: true })
  Description: string | null;

  @ApiProperty({ type: Number })
  DisplayOrder: number;
}

export class StorefrontWidgetZoneListDto {
  @ApiProperty({ type: () => [StorefrontWidgetZoneDto] })
  Items: StorefrontWidgetZoneDto[];
}

export class StorefrontWidgetZoneProductsDto extends StorefrontProductPageDto {
  @ApiProperty({ type: () => StorefrontWidgetZoneDto })
  Zone: StorefrontWidgetZoneDto;
}

export class StorefrontWidgetZoneListResponseDto {
  @ApiProperty({ type: () => StorefrontWidgetZoneListDto })
  Data: StorefrontWidgetZoneListDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}

export class StorefrontWidgetZoneProductsResponseDto {
  @ApiProperty({ type: () => StorefrontWidgetZoneProductsDto })
  Data: StorefrontWidgetZoneProductsDto;

  @ApiProperty({ type: String })
  Message: string;

  @ApiProperty({ type: [String] })
  ErrorList: string[];
}
