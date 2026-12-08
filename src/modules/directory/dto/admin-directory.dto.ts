import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';

export const MAX_PLACE_NAME_LENGTH = 100;
const MAX_DISPLAY_ORDER = 1_000_000;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** The body of creating or replacing a district or a city. */
export class PlaceFormDto {
  @ApiProperty({
    maxLength: MAX_PLACE_NAME_LENGTH,
    example: 'Gazipur',
    description:
      'Unique among districts, or among the cities of the district, ignoring case.',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_PLACE_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    default: true,
    description:
      'Unpublished places are hidden from customers and cannot be chosen for an address or a shipping rate.',
  })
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

export class AdminCityDto {
  @ApiProperty({ example: 6 })
  cityId: number;

  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({ example: 'Mirpur' })
  name: string;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;
}

export class AdminDistrictDto {
  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({ example: 'Dhaka' })
  name: string;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({
    example: 12,
    description: 'Cities of the district, published or not.',
  })
  cityCount: number;
}

export class AdminDistrictDetailsDto extends AdminDistrictDto {
  @ApiProperty({
    type: () => [AdminCityDto],
    description: 'Every city of the district, published or not.',
  })
  cities: AdminCityDto[];
}

export class AdminDistrictListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ example: 'dha', description: 'Part of the name.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_PLACE_NAME_LENGTH)
  q?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  published?: 'true' | 'false';
}

export class AdminDistrictPageDto {
  @ApiProperty({ type: () => [AdminDistrictDto] })
  items: AdminDistrictDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 64 })
  totalCount: number;

  @ApiProperty({ example: 4 })
  totalPages: number;
}

export class AdminDistrictPageResponseDto extends ApiSuccessResponseDto<AdminDistrictPageDto> {
  @ApiProperty({ example: 'Districts' })
  declare message: string;

  @ApiProperty({ type: () => AdminDistrictPageDto })
  data: AdminDistrictPageDto;
}

export class AdminDistrictResponseDto extends ApiSuccessResponseDto<AdminDistrictDetailsDto> {
  @ApiProperty({ example: 'District' })
  declare message: string;

  @ApiProperty({ type: () => AdminDistrictDetailsDto })
  data: AdminDistrictDetailsDto;
}

export class AdminCityListResponseDto extends ApiSuccessResponseDto<
  AdminCityDto[]
> {
  @ApiProperty({ example: 'Cities' })
  declare message: string;

  @ApiProperty({ type: () => [AdminCityDto] })
  data: AdminCityDto[];
}

export class AdminCityResponseDto extends ApiSuccessResponseDto<AdminCityDto> {
  @ApiProperty({ example: 'City' })
  declare message: string;

  @ApiProperty({ type: () => AdminCityDto })
  data: AdminCityDto;
}

export class PlaceImportQueryDto {
  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'false',
    description: '`true` checks the file and saves nothing.',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  dryRun?: 'true' | 'false';
}

export class PlaceImportResultDto {
  @ApiProperty({ example: false })
  dryRun: boolean;

  @ApiProperty({ example: 503, description: 'Rows with a district.' })
  totalRows: number;

  @ApiProperty({ example: 0 })
  districtsAdded: number;

  @ApiProperty({ example: 503 })
  areasAdded: number;

  @ApiProperty({
    example: 0,
    description:
      'Rows that add nothing: their places exist or came earlier in the file.',
  })
  rowsSkipped: number;

  @ApiProperty({
    type: [String],
    example: [],
    description: 'The districts added; give them shipping rates.',
  })
  newDistricts: string[];
}

export class PlaceImportResponseDto extends ApiSuccessResponseDto<PlaceImportResultDto> {
  @ApiProperty({ example: 'Directory imported' })
  declare message: string;

  @ApiProperty({ type: () => PlaceImportResultDto })
  data: PlaceImportResultDto;
}
