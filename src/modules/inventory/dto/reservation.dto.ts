import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import type { ReservationStatus } from '../../../database/schema/product-catalog.js';

export const RESERVATION_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CONSUMED',
  'RELEASED',
  'EXPIRED',
] as const;

export class ReservationQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ enum: RESERVATION_STATUSES })
  @IsOptional()
  @IsIn(RESERVATION_STATUSES)
  status?: ReservationStatus;
}

export class ReservationItemDto {
  @ApiProperty()
  variantId: number;

  @ApiProperty()
  sku: string;

  @ApiProperty()
  quantity: number;
}

export class ReservationDto {
  @ApiProperty()
  reservationId: number;

  @ApiProperty()
  reference: string;

  @ApiProperty({ enum: RESERVATION_STATUSES })
  status: ReservationStatus;

  @ApiProperty({ type: String, nullable: true })
  expiresAt: string | null;

  @ApiProperty({ type: Number, nullable: true })
  orderId: number | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ type: () => [ReservationItemDto] })
  items: ReservationItemDto[];
}

export class ReservationPageDto {
  @ApiProperty({ type: () => [ReservationDto] })
  items: ReservationDto[];

  @ApiProperty()
  totalCount: number;
}

export class ReservationResponseDto extends ApiSuccessResponseDto<ReservationDto> {
  @ApiProperty({ type: () => ReservationDto })
  data: ReservationDto;
}

export class ReservationPageResponseDto extends ApiSuccessResponseDto<ReservationPageDto> {
  @ApiProperty({ type: () => ReservationPageDto })
  data: ReservationPageDto;
}
