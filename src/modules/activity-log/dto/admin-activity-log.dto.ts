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
import { Permission } from '../../security/permissions.js';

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
    format: 'date-time',
    example: '2026-12-01T00:00:00Z',
    description: 'At or after.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  createdFrom?: Date;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    example: '2026-12-31T23:59:59Z',
    description: 'At or before.',
  })
  @IsOptional()
  @Type(() => Date)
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

  @ApiProperty({ type: String, nullable: true, example: '203.0.113.7' })
  ipAddress: string | null;

  @ApiProperty({ type: Date })
  createdAt: Date;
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
