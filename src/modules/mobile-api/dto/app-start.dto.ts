import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { DEVICE_TYPES, DeviceType } from '../device-type.js';

export const MAX_SUBSCRIPTION_ID_LENGTH = 4096;

/** Body of `POST /appstart`. The device itself is the `deviceId` header. */
export class AppStartRequestDto {
  @ApiProperty({
    enum: [...DEVICE_TYPES],
    example: DeviceType.Android,
    description: '5 Android, 10 iOS, 20 others.',
  })
  @IsIn(DEVICE_TYPES, { message: 'deviceType must be 5, 10 or 20' })
  deviceType: DeviceType;

  @ApiProperty({
    example: 'fGx1c2VyLXRva2Vu:APA91bExampleRegistrationToken',
    maxLength: MAX_SUBSCRIPTION_ID_LENGTH,
    description: 'The Firebase Cloud Messaging registration token.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBSCRIPTION_ID_LENGTH)
  @Matches(/^\S+$/, { message: 'subscriptionId must not contain spaces' })
  subscriptionId: string;
}

export class AppStartResponseDto {
  @ApiProperty({ example: true })
  Data: boolean;

  @ApiProperty({ example: 'Device registered successfully.' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
