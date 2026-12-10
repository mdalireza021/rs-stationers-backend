import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { DayBoundaryDate } from '../../../common/utils/day-boundary.util.js';
import { Permission } from '../../security/permissions.js';

/** How a date-only filter reads, for the API docs. */
const WHOLE_DAY =
  'A date alone (`2026-12-31`) is that whole day in Dhaka time.';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Query of `GET /admin/activity-log`. */
export class AdminActivityLogQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    example: 1,
    description: 'The administrator.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  customerId?: number;

  @ApiPropertyOptional({ enum: Permission, enumName: 'Permission' })
  @IsOptional()
  @IsEnum(Permission)
  permission?: Permission;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-01',
    description: `At or after. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('start')
  @IsDate()
  createdFrom?: Date;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-31',
    description: `At or before. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('end')
  @IsDate()
  createdTo?: Date;

  @ApiPropertyOptional({
    example: 'ship',
    description: 'Part of the summary or the route.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class AdminActivityLogEntryDto {
  @ApiProperty({ example: 31 })
  activityLogId: number;

  @ApiProperty({ example: 1, description: 'The administrator.' })
  customerId: number;

  @ApiProperty({ enum: Permission, enumName: 'Permission' })
  permission: Permission;

  @ApiProperty({ type: String, nullable: true, example: 'Ship an order' })
  summary: string | null;

  @ApiProperty({ example: 'POST' })
  method: string;

  @ApiProperty({ example: '/api/v1/admin/orders/:orderId/ship' })
  route: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { orderId: '7' },
  })
  params: Record<string, string>;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { orderStatus: 'Pending' },
    description: 'The query string of a logged read, such as an export.',
  })
  query: Record<string, string>;

  @ApiProperty({ type: String, nullable: true, example: '203.0.113.7' })
  ipAddress: string | null;

  @ApiProperty({ type: Date })
  createdAt: Date;
}

export class AdminActivityLogAdminDto {
  @ApiProperty({ example: 1 })
  customerId: number;

  @ApiProperty({ type: String, nullable: true, example: 'owner@example.com' })
  email: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Rahim' })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Uddin' })
  lastName: string | null;
}

/** One entry with the administrator who made the change. */
export class AdminActivityLogDetailDto extends AdminActivityLogEntryDto {
  @ApiProperty({
    type: () => AdminActivityLogAdminDto,
    nullable: true,
    description: 'Null when the administrator no longer exists.',
  })
  admin: AdminActivityLogAdminDto | null;
}

export class AdminActivityLogDetailResponseDto extends ApiSuccessResponseDto<AdminActivityLogDetailDto> {
  @ApiProperty({ example: 'Activity log entry' })
  declare message: string;

  @ApiProperty({ type: () => AdminActivityLogDetailDto })
  data: AdminActivityLogDetailDto;
}

export class AdminActivityLogClearedDto {
  @ApiProperty({ example: 42, description: 'How many entries were deleted.' })
  deletedCount: number;
}

export class AdminActivityLogClearedResponseDto extends ApiSuccessResponseDto<AdminActivityLogClearedDto> {
  @ApiProperty({ example: 'Activity log cleared' })
  declare message: string;

  @ApiProperty({ type: () => AdminActivityLogClearedDto })
  data: AdminActivityLogClearedDto;
}

export class AdminActivityLogPageDto {
  @ApiProperty({ type: () => [AdminActivityLogEntryDto] })
  items: AdminActivityLogEntryDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminActivityLogPageResponseDto extends ApiSuccessResponseDto<AdminActivityLogPageDto> {
  @ApiProperty({ example: 'Activity log' })
  declare message: string;

  @ApiProperty({ type: () => AdminActivityLogPageDto })
  data: AdminActivityLogPageDto;
}
