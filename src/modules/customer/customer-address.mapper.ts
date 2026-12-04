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

export function toAddressDraft(form: CustomerAddressFormDto): AddressDraft {
  return {
    firstName: text(form.FirstName),
    lastName: text(form.LastName),
    email: text(form.Email)?.toLowerCase() ?? null,
    phone: normalizedPhone(form.Phone),
    districtId: form.DistrictId ?? null,
    cityId: form.CityId ?? null,
    area: text(form.Area),
    streetAddress: text(form.StreetAddress),
    zipPostalCode: text(form.ZipPostalCode),
  };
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
