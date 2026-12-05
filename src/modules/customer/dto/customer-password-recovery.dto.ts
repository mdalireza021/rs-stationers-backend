import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PASSWORD_MIN_LENGTH } from './customer-register.dto.js';

const PASSWORD_MAX_LENGTH = 128;
const TOKEN_MAX_LENGTH = 128;

const TOKEN_DOCS = {
  example: 'mJx1v0bq3l3dHq3S2xY8m3oQnA7p1kq3Rw9tGd4LZb0',
  description:
    'The `token` query parameter of the link in the password recovery email.',
};

/** The password recovery form, as nopCommerce's `PasswordRecoveryModel`. */
export class CustomerPasswordRecoveryFormDto {
  @ApiProperty({ example: 'customer@example.com', maxLength: 254 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(254)
  @IsEmail()
  Email: string;
}

/** Body of `POST /customer/passwordrecovery`. */
export class CustomerPasswordRecoveryRequestDto {
  @ApiProperty({ type: () => CustomerPasswordRecoveryFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerPasswordRecoveryFormDto)
  Data: CustomerPasswordRecoveryFormDto;
}

export class CustomerPasswordRecoveryTokenDto {
  @ApiProperty(TOKEN_DOCS)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TOKEN_MAX_LENGTH)
  Token: string;
}

/** Body of `POST /customer/passwordrecovery/check`. */
export class CustomerPasswordRecoveryCheckRequestDto {
  @ApiProperty({ type: () => CustomerPasswordRecoveryTokenDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerPasswordRecoveryTokenDto)
  Data: CustomerPasswordRecoveryTokenDto;
}

/** The new password, as nopCommerce's `PasswordRecoveryConfirmModel`. */
export class CustomerPasswordRecoveryConfirmFormDto extends CustomerPasswordRecoveryTokenDto {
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

/** Body of `POST /customer/passwordrecovery/confirm`. */
export class CustomerPasswordRecoveryConfirmRequestDto {
  @ApiProperty({ type: () => CustomerPasswordRecoveryConfirmFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerPasswordRecoveryConfirmFormDto)
  Data: CustomerPasswordRecoveryConfirmFormDto;
}

export class CustomerPasswordRecoveryCheckResultDto {
  @ApiProperty({
    example: 'customer@example.com',
    description: 'The account whose password the link resets.',
  })
  Email: string;
}

/** Body of a successful `POST /customer/passwordrecovery/check`. */
export class CustomerPasswordRecoveryCheckResponseDto {
  @ApiProperty({ type: () => CustomerPasswordRecoveryCheckResultDto })
  Data: CustomerPasswordRecoveryCheckResultDto;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}

/** A `Message` / `ErrorList` envelope without `Data`. */
export class CustomerPasswordRecoveryResponseDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Your password has been changed',
  })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
