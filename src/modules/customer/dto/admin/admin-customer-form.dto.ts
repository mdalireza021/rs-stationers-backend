import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../../common/pipes/parse-positive-int.pipe.js';
import {
  ASSIGNABLE_ROLES,
  CustomerRole,
} from '../../../security/permissions.js';
import { PASSWORD_MIN_LENGTH } from '../customer-register.dto.js';
import { AdminCustomerAddressDto } from './admin-customer.dto.js';

const PASSWORD_MAX_LENGTH = 128;

/**
 * Body of `PUT /admin/customers/:customerId`: the customer's profile, as the
 * app's profile form. Blank text is stored as null; fields the store turned
 * off are stored as null; a field the store requires must be filled in.
 */
export class AdminCustomerProfileFormDto {
  @ApiProperty({
    maxLength: 254,
    example: 'jane@example.com',
    description:
      'The email the customer signs in with; unique among customers. Changing it drops a pending recovery link and tells the old address.',
  })
  @IsString()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'F' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  gender?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Jane' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '1995-04-12T00:00:00+06:00',
    description: 'ISO 8601, not in the future.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  dateOfBirth?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '+8801700000000',
    description:
      'Unique among customers. Spaces, `-`, `(`, `)` and `.` are dropped; then 7 to 15 digits, optionally starting with +.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'House 12, Road 5',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  streetAddress?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1216' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  zipPostalCode?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mirpur 10' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  area?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: null,
    description: 'A published district, when the store shows the field.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  districtId?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: null,
    description:
      'A published city of the district, when the store shows the field.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  cityId?: number | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true, example: false })
  @IsOptional()
  @IsBoolean()
  newsletter?: boolean | null;
}

/** Body of `POST /admin/customers`. */
export class AdminCustomerCreateFormDto extends AdminCustomerProfileFormDto {
  @ApiPropertyOptional({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description:
      'Leave out to let the customer choose one: send them a password recovery link once the account exists. Never returned.',
  })
  @IsOptional()
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password?: string;

  @ApiPropertyOptional({
    enum: ASSIGNABLE_ROLES,
    isArray: true,
    default: [CustomerRole.Registered],
    description: 'Must include Registered.',
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(Object.values(CustomerRole).length)
  @ArrayUnique()
  @IsIn(ASSIGNABLE_ROLES, { each: true })
  roles?: CustomerRole[];

  @ApiPropertyOptional({
    default: true,
    description: 'An inactive customer cannot sign in.',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** Body of `PUT /admin/customers/:customerId/password`. */
export class AdminCustomerPasswordFormDto {
  @ApiProperty({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: 'The new password. Never returned.',
  })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}

/** Body of creating or replacing an address in a customer's address book. */
export class AdminCustomerAddressFormDto {
  @ApiPropertyOptional({
    type: Boolean,
    example: false,
    description:
      'True makes this the default address; otherwise the default stays.',
  })
  @IsOptional()
  @IsBoolean()
  isDefaultAddress?: boolean;

  @ApiPropertyOptional({
    example: 1,
    description: '1 Home (when left out), 2 Office, 3 Other.',
  })
  @IsOptional()
  @IsInt()
  addressType?: number;

  @ApiProperty({ example: 'Jane Doe' })
  @IsString()
  @MaxLength(200)
  fullName: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'jane@example.com',
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '+8801700000000',
    description:
      'Spaces, `-`, `(`, `)` and `.` are dropped; then 7 to 15 digits, optionally starting with +.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @ApiProperty({ example: 14, description: 'A published district.' })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  districtId: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 6,
    description:
      'A published city of the district; required when the district has any.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  cityId?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'House 12, Road 5',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  streetAddress?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1216' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  zipPostalCode?: string | null;
}

export class AdminCustomerAddressResponseDto extends ApiSuccessResponseDto<AdminCustomerAddressDto> {
  @ApiProperty({ example: 'Address' })
  declare message: string;

  @ApiProperty({ type: () => AdminCustomerAddressDto })
  data: AdminCustomerAddressDto;
}

export class AdminCustomerAddressListResponseDto extends ApiSuccessResponseDto<
  AdminCustomerAddressDto[]
> {
  @ApiProperty({ example: 'Addresses' })
  declare message: string;

  @ApiProperty({ type: () => [AdminCustomerAddressDto] })
  data: AdminCustomerAddressDto[];
}

/** What `POST /admin/customers/:customerId/password-recovery` did. */
export class AdminPasswordRecoverySentDto {
  @ApiProperty({
    example: 'jane@example.com',
    description: 'The address the link went to.',
  })
  sentTo: string;
}

export class AdminPasswordRecoverySentResponseDto extends ApiSuccessResponseDto<AdminPasswordRecoverySentDto> {
  @ApiProperty({ example: 'Password recovery link sent' })
  declare message: string;

  @ApiProperty({ type: () => AdminPasswordRecoverySentDto })
  data: AdminPasswordRecoverySentDto;
}
