import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { DEVICE_TYPES, DeviceType } from '../device-type.js';
import { MAX_SUBSCRIPTION_ID_LENGTH } from './app-start.dto.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export type CustomerType = 'Guest' | 'Registered';

/** Query of `GET /admin/mobile-devices`. */
export class AdminMobileDeviceQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({
    example: 'jane@',
    description:
      "The start of the signed-in customer's email, any case. Guests never match.",
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    example: 'fGx1c2Vy',
    description: 'The start of the FCM token, as written.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_SUBSCRIPTION_ID_LENGTH)
  subscriptionId?: string;

  @ApiPropertyOptional({
    enum: [...DEVICE_TYPES],
    description: '5 Android, 10 iOS, 20 others.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn(DEVICE_TYPES, { message: 'deviceType must be 5, 10 or 20' })
  deviceType?: DeviceType;
}

export class AdminMobileDeviceDto {
  @ApiProperty({ example: 12 })
  mobileDeviceId: number;

  @ApiProperty({ enum: ['Guest', 'Registered'], example: 'Registered' })
  customerType: CustomerType;

  @ApiProperty({ type: Number, nullable: true, example: 7 })
  customerId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'jane@example.com',
    description: '`Guest` for a guest; null for a customer without an email.',
  })
  customerEmail: string | null;

  @ApiProperty({ enum: [...DEVICE_TYPES], example: DeviceType.Android })
  deviceType: DeviceType;

  @ApiProperty({ example: 'Android' })
  deviceTypeName: string;

  @ApiProperty({ example: '4f1c2a7e-9b3d-4c1a-8f2e-6a5b0d9c7e11' })
  deviceId: string;

  @ApiProperty({ example: 'fGx1c2VyLXRva2Vu:APA91bExampleRegistrationToken' })
  subscriptionId: string;

  @ApiProperty({ type: Date })
  createdOn: Date;

  @ApiProperty({ type: Date })
  updatedOn: Date;
}

export class AdminMobileDevicePageDto {
  @ApiProperty({ type: () => [AdminMobileDeviceDto] })
  items: AdminMobileDeviceDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminMobileDevicePageResponseDto extends ApiSuccessResponseDto<AdminMobileDevicePageDto> {
  @ApiProperty({ example: 'Mobile devices' })
  declare message: string;

  @ApiProperty({ type: () => AdminMobileDevicePageDto })
  data: AdminMobileDevicePageDto;
}

export class AdminMobileDeviceResponseDto extends ApiSuccessResponseDto<AdminMobileDeviceDto> {
  @ApiProperty({ example: 'Mobile device' })
  declare message: string;

  @ApiProperty({ type: () => AdminMobileDeviceDto })
  data: AdminMobileDeviceDto;
}
