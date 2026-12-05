import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CustomerInfoDto } from './customer-info.dto.js';

/**
 * Body of `GET` and `POST /customer/info`: the signed-in customer's profile
 * in the mobile app's `Data` / `Message` / `ErrorList` envelope. The routes
 * skip `ResponseTransformInterceptor`.
 */
export class CustomerInfoResponseDto {
  @ApiProperty({ type: () => CustomerInfoDto, nullable: true })
  Data: CustomerInfoDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    nullable: true,
    example: [''],
  })
  ErrorList: (string | null)[] | null;
}

/** The edited profile, with the current password to change the email. */
export class CustomerInfoUpdateDto extends CustomerInfoDto {
  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    format: 'password',
    maxLength: 128,
    example: null,
    description:
      'The current password. Required when `Email` changes, and only then checked; a wrong one counts as a failed sign-in. Never returned.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  Password?: string | null;
}

/** Body of `POST /customer/info`: the edited profile under `Data`. */
export class CustomerInfoRequestDto {
  @ApiProperty({ type: () => CustomerInfoUpdateDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerInfoUpdateDto)
  Data: CustomerInfoUpdateDto;
}
