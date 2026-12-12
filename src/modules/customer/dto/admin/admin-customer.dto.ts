import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';
import { AdminPageQueryDto } from '../../../../common/dto/admin-page-query.dto.js';
import {
  ASSIGNABLE_ROLES,
  CustomerRole,
} from '../../../security/permissions.js';

/** A customer in the admin list. */
export class AdminCustomerSummaryDto {
  @ApiProperty({ example: 1 })
  customerId: number;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  email: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Jane' })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Doe' })
  lastName: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+8801700000000' })
  phone: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    example: [CustomerRole.Registered],
  })
  roles: string[];

  @ApiProperty({
    example: true,
    description: 'False when the account was deactivated.',
  })
  active: boolean;

  @ApiProperty({
    example: false,
    description:
      'Whether sign-in is locked now after too many wrong passwords.',
  })
  lockedOut: boolean;

  @ApiProperty({
    example: false,
    description:
      'True once an administrator deleted the account. The record stays for its orders; it cannot sign in or be changed.',
  })
  deleted: boolean;

  @ApiProperty({ type: Date, example: '2026-11-02T08:15:00.000Z' })
  createdAt: Date;
}

/** An address in the customer's address book. */
export class AdminCustomerAddressDto {
  @ApiProperty({ example: 1 })
  addressId: number;

  @ApiProperty({ example: true })
  isDefaultAddress: boolean;

  @ApiProperty({ example: 1, description: '1 Home, 2 Office, 3 Other.' })
  addressType: number;

  @ApiProperty({ example: 'Jane Doe' })
  fullName: string;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  email: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+8801700000000' })
  phone: string | null;

  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  cityId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  streetAddress: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  zipPostalCode: string | null;

  @ApiProperty({ type: Date, example: '2026-11-02T08:20:00.000Z' })
  createdAt: Date;
}

/** Everything stored about a customer, except the password. */
export class AdminCustomerDto extends AdminCustomerSummaryDto {
  @ApiProperty({ type: String, nullable: true, example: 'F' })
  gender: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1995-04-12T00:00:00+06:00',
  })
  dateOfBirth: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  streetAddress: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  zipPostalCode: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mirpur 10' })
  area: string | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  districtId: number | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  cityId: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: true })
  newsletter: boolean | null;

  @ApiProperty({
    example: 0,
    description: 'Wrong passwords since the last sign-in or lockout.',
  })
  failedLoginAttempts: number;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: null,
    description: 'Sign-in is refused until then.',
  })
  lockedUntil: Date | null;

  @ApiProperty({ type: Date, nullable: true, example: null })
  passwordChangedAt: Date | null;

  @ApiProperty({ type: Date, example: '2026-11-20T10:00:00.000Z' })
  updatedAt: Date;

  @ApiProperty({ type: Date, nullable: true, example: null })
  deletedAt: Date | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description:
      'The email the account had when it was deleted; `email` is then null, so a new account may use it.',
  })
  deletedEmail: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'The phone the account had when it was deleted.',
  })
  deletedPhone: string | null;

  @ApiProperty({ type: () => [AdminCustomerAddressDto] })
  addresses: AdminCustomerAddressDto[];
}

export class AdminCustomerResponseDto extends ApiSuccessResponseDto<AdminCustomerDto> {
  @ApiProperty({ example: 'Customer' })
  declare message: string;

  @ApiProperty({ type: () => AdminCustomerDto })
  data: AdminCustomerDto;
}

export class AdminCustomerPageDto {
  @ApiProperty({ type: () => [AdminCustomerSummaryDto] })
  items: AdminCustomerSummaryDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminCustomerPageResponseDto extends ApiSuccessResponseDto<AdminCustomerPageDto> {
  @ApiProperty({ example: 'Customers' })
  declare message: string;

  @ApiProperty({ type: () => AdminCustomerPageDto })
  data: AdminCustomerPageDto;
}

/** Filters of `GET /admin/customers` and its export. */
export class AdminCustomerFilterQueryDto {
  @ApiPropertyOptional({
    example: 'jane',
    description:
      'Part of the email, first or last name or phone, ignoring case; or a customer id. With an @ after its first character (`jane@`, `jane.doe@ex`), the start of the email.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(254)
  q?: string;

  @ApiPropertyOptional({ enum: CustomerRole })
  @IsOptional()
  @IsEnum(CustomerRole)
  role?: CustomerRole;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'false',
    description:
      'true lists only deleted customers; otherwise they are left out. Search them by id or name: their email and phone are cleared.',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  deleted?: 'true' | 'false';
}

/** Query of `GET /admin/customers`: a page of what passes the filters. */
export class AdminCustomerListQueryDto extends IntersectionType(
  AdminPageQueryDto,
  AdminCustomerFilterQueryDto,
) {}

/** Body of `PUT /admin/customers/:customerId/roles`. */
export class CustomerRolesFormDto {
  @ApiProperty({
    enum: ASSIGNABLE_ROLES,
    isArray: true,
    example: [CustomerRole.Registered, CustomerRole.Administrators],
    description:
      'Every role the customer should have. Must include Registered. SuperAdministrators cannot be set here (only `npm run admin:grant` gives it); a customer who has it keeps it.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(Object.values(CustomerRole).length)
  @ArrayUnique()
  @IsIn(ASSIGNABLE_ROLES, { each: true })
  roles: CustomerRole[];
}

/** Body of `PUT /admin/customers/:customerId/active`. */
export class CustomerActiveFormDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  active: boolean;
}
