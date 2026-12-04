import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsString,
  MaxLength,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';

/**
 * Validators run only for non-null values, so every property accepts null
 * but must still be present in the request (nullable, not optional).
 */
const unlessNull = (options?: ValidationOptions) =>
  ValidateIf((_object, value) => value !== null, options);

/**
 * The login form: its defaults (`GET /customer/login`) and the credentials
 * a customer submits (`POST /customer/login`). Property names, including
 * `ChoosenEmail`, are part of the client contract.
 */
export class CustomerLoginFormDto {
  @ApiProperty({ type: String, nullable: true, example: null, maxLength: 32 })
  @unlessNull()
  @IsString()
  @MaxLength(32)
  Phone: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    maxLength: 16,
    description: 'One-time password, for phone sign-in.',
  })
  @unlessNull()
  @IsString()
  @MaxLength(16)
  Otp: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    maxLength: 254,
    description:
      'Spelling kept for backward compatibility with existing clients.',
  })
  @unlessNull()
  @IsString()
  @MaxLength(254)
  ChoosenEmail: string | null;

  @ApiProperty({ type: String, nullable: true, example: null, maxLength: 254 })
  @unlessNull()
  @IsString()
  @MaxLength(254)
  Email: string | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    example: false,
    description: 'True when the customer signs in with a phone number.',
  })
  @unlessNull()
  @IsBoolean()
  PhoneEnabled: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    maxLength: 128,
    format: 'password',
  })
  @unlessNull()
  @IsString()
  @MaxLength(128)
  Password: string | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  @unlessNull()
  @IsBoolean()
  RememberMe: boolean | null;
}

/**
 * Body of `GET /customer/login`, in the mobile app's `Data` / `Message` /
 * `ErrorList` envelope. The route skips `ResponseTransformInterceptor`.
 */
export class CustomerLoginFormResponseDto {
  @ApiProperty({ type: () => CustomerLoginFormDto, nullable: true })
  Data: CustomerLoginFormDto | null;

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
