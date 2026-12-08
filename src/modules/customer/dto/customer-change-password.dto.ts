import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PASSWORD_MIN_LENGTH } from './customer-register.dto.js';

const PASSWORD_MAX_LENGTH = 128;

/** The change-password form, as nopCommerce's `ChangePasswordModel`. */
export class CustomerChangePasswordFormDto {
  @ApiProperty({ format: 'password', example: '123456' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  OldPassword: string;

  @ApiProperty({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    example: 'n3w-secret',
  })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  NewPassword: string;

  @ApiProperty({
    format: 'password',
    example: 'n3w-secret',
    description: 'Must equal `NewPassword`.',
  })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  ConfirmNewPassword: string;
}

/** Body of `POST /customer/changepassword`. */
export class CustomerChangePasswordRequestDto {
  @ApiProperty({ type: () => CustomerChangePasswordFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerChangePasswordFormDto)
  Data: CustomerChangePasswordFormDto;
}

export class CustomerChangePasswordResultDto {
  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description:
      'A new customer token (valid 30 days) that replaces the one sent: every token issued before the change is rejected from now on.',
  })
  Token: string;
}

/** Body of a successful `POST /customer/changepassword`. */
export class CustomerChangePasswordResponseDto {
  @ApiProperty({ type: () => CustomerChangePasswordResultDto })
  Data: CustomerChangePasswordResultDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Password was changed',
  })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
