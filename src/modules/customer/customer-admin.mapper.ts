import { rolesOf } from '../security/permissions.js';
import type {
  AdminCustomerAddressDto,
  AdminCustomerDto,
  AdminCustomerSummaryDto,
} from './dto/admin/admin-customer.dto.js';
import type { CustomerAddress } from './schemas/customer-address.schema.js';
import type { Customer } from './schemas/customer.schema.js';

/** A customer in the admin list. Customers saved before `active` existed are active. */
export function toAdminCustomerSummaryDto(
  customer: Customer,
  now: Date,
): AdminCustomerSummaryDto {
  return {
    customerId: customer.customerId,
    email: customer.email,
    firstName: customer.firstName,
    lastName: customer.lastName,
    phone: customer.phone,
    roles: rolesOf(customer),
    active: customer.active !== false,
    lockedOut: !!customer.lockedUntil && customer.lockedUntil > now,
    deleted: customer.deleted === true,
    createdAt: customer.createdAt,
  };
}

/** Everything stored about a customer, except the password hash. */
export function toAdminCustomerDto(
  customer: Customer,
  now: Date,
): AdminCustomerDto {
  return {
    ...toAdminCustomerSummaryDto(customer, now),
    gender: customer.gender,
    dateOfBirth: customer.dateOfBirth,
    streetAddress: customer.streetAddress,
    zipPostalCode: customer.zipPostalCode,
    area: customer.area,
    districtId: customer.districtId,
    cityId: customer.cityId,
    newsletter: customer.newsletter,
    failedLoginAttempts: customer.failedLoginAttempts,
    lockedUntil: customer.lockedUntil,
    passwordChangedAt: customer.passwordChangedAt ?? null,
    updatedAt: customer.updatedAt,
    deletedAt: customer.deletedAt ?? null,
    deletedEmail: customer.deletedEmail ?? null,
    deletedPhone: customer.deletedPhone ?? null,
    addresses: (customer.addresses ?? []).map(toAdminCustomerAddressDto),
  };
}

export function toAdminCustomerAddressDto(
  address: CustomerAddress,
): AdminCustomerAddressDto {
  return {
    addressId: address.addressId,
    firstName: address.firstName,
    lastName: address.lastName,
    email: address.email,
    phone: address.phone,
    districtId: address.districtId,
    cityId: address.cityId,
    area: address.area,
    streetAddress: address.streetAddress,
    zipPostalCode: address.zipPostalCode,
    createdAt: address.createdAt,
  };
}
