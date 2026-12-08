import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CustomerInfoDto } from './customer-info.dto.js';

/** Minimum password length for new accounts. */
export const PASSWORD_MIN_LENGTH = 6;

/** The registration form: the customer profile plus a password. */
export class CustomerRegisterFormDto extends CustomerInfoDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: 128,
    description:
      'Required when registering (null is rejected); always null in the GET form. Never returned.',
  })
  // Not nullable in requests: a missing or null password fails IsString.
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(128)
  Password: string | null;
}

/**
 * Body of `GET /customer/register`: the empty registration form with the
 * store settings, in the mobile app's `Data` / `Message` / `ErrorList`
 * envelope. The route skips `ResponseTransformInterceptor`.
 */
export class CustomerRegisterFormResponseDto {
  @ApiProperty({ type: () => CustomerRegisterFormDto, nullable: true })
  Data: CustomerRegisterFormDto | null;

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

/** Body of `POST /customer/register`: the filled-in registration form under `Data`. */
export class CustomerRegisterRequestDto {
  @ApiProperty({ type: () => CustomerRegisterFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerRegisterFormDto)
  Data: CustomerRegisterFormDto;
}
