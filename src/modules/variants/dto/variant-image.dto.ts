import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';

const HTTPS = { protocols: ['https'], require_protocol: true };
const MAX_URL = 2000;

export class VariantImageFormDto {
  @ApiProperty({ example: 'https://res.cloudinary.com/demo/pen.jpg' })
  @IsUrl(HTTPS)
  @MaxLength(MAX_URL)
  url: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl(HTTPS)
  @MaxLength(MAX_URL)
  thumbUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl(HTTPS)
  @MaxLength(MAX_URL)
  fullSizeUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  altText?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @ApiPropertyOptional({
    description: 'True moves the primary picture here.',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({ description: 'Goes last if left out.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  displayOrder?: number;
}

export class VariantImageDto {
  @ApiProperty()
  imageId: number;

  @ApiProperty()
  url: string;

  @ApiProperty({ type: String, nullable: true })
  thumbUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  fullSizeUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  altText: string | null;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty()
  isPrimary: boolean;

  @ApiProperty()
  displayOrder: number;
}

export class VariantImageListResponseDto extends ApiSuccessResponseDto<
  VariantImageDto[]
> {
  @ApiProperty({ type: () => [VariantImageDto] })
  data: VariantImageDto[];
}
