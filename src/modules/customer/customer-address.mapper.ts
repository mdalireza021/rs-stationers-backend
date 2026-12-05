import type { DirectoryNames } from '../directory/interfaces/address-choices.interface.js';
import { MAX_CUSTOMER_ADDRESSES } from './customer.constants.js';
import { normalizedPhone, text } from './customer.mapper.js';
import type {
  CustomerAddressDto,
  CustomerAddressFormDto,
  CustomerAddressListDto,
} from './dto/customer-address.dto.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from './schemas/customer-address.schema.js';

/**
 * An address form as entered, normalized: text trimmed and blank text null,
 * email lowercased, phone without separators. Required values may still be
 * null here; `validateCustomerAddress` reports them.
 */
export type AddressDraft = {
  [K in keyof CustomerAddressInput]: CustomerAddressInput[K] | null;
};

/** An address as entered in a form, before `normalizeAddress`. */
export type AddressInput = {
  [K in keyof CustomerAddressInput]?: CustomerAddressInput[K] | null;
};

/** The address normalized, as `AddressDraft` says. */
export function normalizeAddress(input: AddressInput): AddressDraft {
  return {
    firstName: text(input.firstName),
    lastName: text(input.lastName),
    email: text(input.email)?.toLowerCase() ?? null,
    phone: normalizedPhone(input.phone),
    districtId: input.districtId ?? null,
    cityId: input.cityId ?? null,
    area: text(input.area),
    streetAddress: text(input.streetAddress),
    zipPostalCode: text(input.zipPostalCode),
  };
}

export function toAddressDraft(form: CustomerAddressFormDto): AddressDraft {
  return normalizeAddress({
    firstName: form.FirstName,
    lastName: form.LastName,
    email: form.Email,
    phone: form.Phone,
    districtId: form.DistrictId,
    cityId: form.CityId,
    area: form.Area,
    streetAddress: form.StreetAddress,
    zipPostalCode: form.ZipPostalCode,
  });
}

/** A saved address for the app, with the names of its district and city. */
export function toCustomerAddressDto(
  address: CustomerAddress,
  names: DirectoryNames,
): CustomerAddressDto {
  return {
    Id: address.addressId,
    FirstName: address.firstName,
    LastName: address.lastName,
    Email: address.email,
    Phone: address.phone,
    DistrictId: address.districtId,
    DistrictName: names.districts.get(address.districtId) ?? null,
    CityId: address.cityId,
    CityName:
      address.cityId === null
        ? null
        : (names.cities.get(address.cityId) ?? null),
    Area: address.area,
    StreetAddress: address.streetAddress,
    ZipPostalCode: address.zipPostalCode,
  };
}

export function toCustomerAddressListDto(
  addresses: readonly CustomerAddress[],
  names: DirectoryNames,
): CustomerAddressListDto {
  return {
    Addresses: addresses.map((address) => toCustomerAddressDto(address, names)),
    MaxAddresses: MAX_CUSTOMER_ADDRESSES,
  };
}
