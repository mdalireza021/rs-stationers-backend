import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { SliderLinkType } from '../home-slider-link.js';

const MAX_URL_LENGTH = 2000;
const MAX_TITLE_LENGTH = 400;
const MAX_DISPLAY_ORDER = 1_000_000;
type UrlOptions = Parameters<typeof IsUrl>[0];

const HTTPS: UrlOptions = { protocols: ['https'], require_protocol: true };
const WEB: UrlOptions = {
  protocols: ['http', 'https'],
  require_protocol: true,
};

/** Blank text is null. */
const trimToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || null : value;

/** The body of creating or replacing a slide. */
export class HomeSliderFormDto {
  @ApiProperty({
    maxLength: MAX_URL_LENGTH,
    example: 'https://res.cloudinary.com/demo/image/upload/back-to-school.jpg',
    description: 'An https URL, e.g. one `POST /admin/pictures` returned.',
  })
  @Transform(trimToNull)
  @IsUrl(HTTPS, { message: 'pictureUrl must be an https URL' })
  @MaxLength(MAX_URL_LENGTH)
  pictureUrl: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_URL_LENGTH,
    description:
      'A picture for phones, an https URL; the apps show `pictureUrl` without one.',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsUrl(HTTPS, { message: 'mobilePictureUrl must be an https URL' })
  @MaxLength(MAX_URL_LENGTH)
  mobilePictureUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_TITLE_LENGTH,
    example: 'Back to school',
    description: "The picture's alternative text and caption.",
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TITLE_LENGTH)
  title?: string | null;

  @ApiPropertyOptional({
    enum: SliderLinkType,
    default: SliderLinkType.None,
    description:
      'Product, Category, Manufacturer and Topic need `entityId`; Url needs `url`.',
  })
  @IsOptional()
  @IsEnum(SliderLinkType)
  linkType?: SliderLinkType;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
    example: 1001,
    description:
      'The product, category, brand or topic id. It must exist (published or not); a hidden one hides the slide.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  entityId?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_URL_LENGTH,
    example: 'https://example.com/offers',
    description: 'An http or https URL, for a Url link.',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsUrl(WEB, { message: 'url must be an http or https URL' })
  @MaxLength(MAX_URL_LENGTH)
  url?: string | null;

  @ApiPropertyOptional({ default: 0, description: 'Lowest first.' })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-01T00:00:00+06:00',
    description: 'Shown from then. Null: from when published.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2027-01-01T00:00:00+06:00',
    description:
      'Shown until then. Null: until unpublished. After `startDate`.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date | null;
}

export class AdminHomeSliderDto {
  @ApiProperty({ example: 1 })
  sliderId: number;

  @ApiProperty({
    example: 'https://res.cloudinary.com/demo/image/upload/back-to-school.jpg',
  })
  pictureUrl: string;

  @ApiProperty({ type: String, nullable: true })
  mobilePictureUrl: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Back to school' })
  title: string | null;

  @ApiProperty({ enum: SliderLinkType, example: SliderLinkType.Category })
  linkType: SliderLinkType;

  @ApiProperty({ type: Number, nullable: true, example: 4 })
  entityId: number | null;

  @ApiProperty({ type: String, nullable: true })
  url: string | null;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ type: Date, nullable: true })
  startDate: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  endDate: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminHomeSliderResponseDto extends ApiSuccessResponseDto<AdminHomeSliderDto> {
  @ApiProperty({ example: 'Slide' })
  declare message: string;

  @ApiProperty({ type: () => AdminHomeSliderDto })
  data: AdminHomeSliderDto;
}

export class AdminHomeSliderListResponseDto extends ApiSuccessResponseDto<
  AdminHomeSliderDto[]
> {
  @ApiProperty({ example: 'Slides' })
  declare message: string;

  @ApiProperty({ type: () => [AdminHomeSliderDto] })
  data: AdminHomeSliderDto[];
}
