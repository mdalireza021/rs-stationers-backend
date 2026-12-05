import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';

export const MAX_SYSTEM_NAME_LENGTH = 100;
export const MAX_TITLE_LENGTH = 400;
export const MAX_BODY_LENGTH = 100_000;
const MAX_META_LENGTH = 1000;
const MAX_DISPLAY_ORDER = 1_000_000;

/** A letter, then letters, digits, `_`, `.` or `-`: `AboutUs`, `Help.Sizes`. */
export const SYSTEM_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*$/;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Blank text is stored as null. */
const trimToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || null : value;

/** The body of creating or replacing a topic. */
export class TopicFormDto {
  @ApiProperty({
    maxLength: MAX_SYSTEM_NAME_LENGTH,
    example: 'AboutUs',
    description:
      'How apps find the topic: a letter, then letters, digits, `_`, `.` or `-`. Unique, ignoring case. A system topic keeps its system name.',
  })
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_SYSTEM_NAME_LENGTH)
  @Matches(SYSTEM_NAME_PATTERN, {
    message:
      'systemName must start with a letter and hold only letters, digits, _, . or -',
  })
  systemName: string;

  @ApiProperty({ maxLength: MAX_TITLE_LENGTH, example: 'About us' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE_LENGTH)
  title: string;

  @ApiPropertyOptional({
    maxLength: MAX_BODY_LENGTH,
    example: '<p>Rs Stationers has sold pens and paper since 1998.</p>',
    description:
      'HTML. Saved sanitized: formatting, headings, lists, tables, links (http, https, mailto, tel) and https pictures are kept; scripts, styles, event handlers, frames and forms are removed.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_BODY_LENGTH)
  body?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_TITLE_LENGTH,
    example: 'about-us',
    description:
      'The page is `/page/<seName>`; made URL-safe. Left out: a new topic gets one from its title (`-2`, `-3`, ... when taken), an edited one keeps its own. Unique among topics.',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TITLE_LENGTH)
  seName?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  includeInFooter?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  includeInTopMenu?: boolean;

  @ApiPropertyOptional({ default: 0, description: 'Lowest first.' })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_META_LENGTH)
  metaTitle?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_META_LENGTH)
  metaDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_META_LENGTH)
  metaKeywords?: string | null;
}

/** A topic in the admin list. */
export class AdminTopicSummaryDto {
  @ApiProperty({ example: 1 })
  topicId: number;

  @ApiProperty({ example: 'AboutUs' })
  systemName: string;

  @ApiProperty({ example: 'About us' })
  title: string;

  @ApiProperty({ example: 'about-us' })
  seName: string;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ example: true })
  includeInFooter: boolean;

  @ApiProperty({ example: false })
  includeInTopMenu: boolean;

  @ApiProperty({ example: 1 })
  displayOrder: number;

  @ApiProperty({
    example: true,
    description:
      'A topic the store relies on: it cannot be deleted, and its system name cannot change.',
  })
  system: boolean;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

/** A whole topic. */
export class AdminTopicDto extends AdminTopicSummaryDto {
  @ApiProperty({
    example: '<p>Rs Stationers has sold pens and paper since 1998.</p>',
    description: 'Sanitized HTML.',
  })
  body: string;

  @ApiProperty({ type: String, nullable: true })
  metaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaKeywords: string | null;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

/** Filters of `GET /admin/topics`. */
export class AdminTopicFilterQueryDto {
  @ApiPropertyOptional({
    example: 'about',
    description: 'Part of the system name or title, ignoring case.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_TITLE_LENGTH)
  q?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  published?: 'true' | 'false';
}

/** Query of `GET /admin/topics`. */
export class AdminTopicListQueryDto extends IntersectionType(
  AdminPageQueryDto,
  AdminTopicFilterQueryDto,
) {}

export class AdminTopicPageDto {
  @ApiProperty({ type: () => [AdminTopicSummaryDto] })
  items: AdminTopicSummaryDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 5 })
  totalCount: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class AdminTopicPageResponseDto extends ApiSuccessResponseDto<AdminTopicPageDto> {
  @ApiProperty({ example: 'Topics' })
  declare message: string;

  @ApiProperty({ type: () => AdminTopicPageDto })
  data: AdminTopicPageDto;
}

export class AdminTopicResponseDto extends ApiSuccessResponseDto<AdminTopicDto> {
  @ApiProperty({ example: 'Topic' })
  declare message: string;

  @ApiProperty({ type: () => AdminTopicDto })
  data: AdminTopicDto;
}
