import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_DISPLAY_ORDER,
  MAX_NAME_LENGTH,
  MAX_URL_LENGTH,
  URL,
} from './admin-common.dto.js';

/**
 * Body of `POST /admin/manufacturers` and
 * `PUT /admin/manufacturers/:manufacturerId`. A PUT replaces the brand:
 * anything left out takes its default.
 */
export class ManufacturerFormDto {
  @ApiProperty({ maxLength: MAX_NAME_LENGTH, example: 'Matador' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_NAME_LENGTH,
    example: 'matador',
    description:
      'URL slug, unique across products, categories and brands, deleted ones included. Made from the name when null or left out, with `-2`, `-3`, ... added when another item uses it; one given that another item uses is a 409.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  seName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '<p>Pens, erasers and more.</p>',
    description: 'HTML.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'https://cdn.example.com/b/matador.png',
  })
  @IsOptional()
  @IsUrl(URL)
  @MaxLength(MAX_URL_LENGTH)
  pictureUrl?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ default: 0, description: 'Lowest first.' })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

/** A brand as stored, for the admin. */
export class AdminManufacturerDto {
  @ApiProperty({ example: 6 })
  manufacturerId: number;

  @ApiProperty({ example: 'Matador' })
  name: string;

  @ApiProperty({ example: 'matador' })
  seName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  description: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  pictureUrl: string | null;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminManufacturerResponseDto extends ApiSuccessResponseDto<AdminManufacturerDto> {
  @ApiProperty({ example: 'Manufacturer' })
  declare message: string;

  @ApiProperty({ type: () => AdminManufacturerDto })
  data: AdminManufacturerDto;
}

export class AdminManufacturerListResponseDto extends ApiSuccessResponseDto<
  AdminManufacturerDto[]
> {
  @ApiProperty({ example: 'Manufacturers' })
  declare message: string;

  @ApiProperty({
    type: () => [AdminManufacturerDto],
    description:
      'Every brand that is not deleted, published or not, in display order.',
  })
  data: AdminManufacturerDto[];
}
