import { addressText } from '../directory/stored-address.js';
import { normalizedPhone, text } from './customer.mapper.js';
import type { CustomerAddressFormDto } from './dto/customer-address.dto.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from './schemas/customer-address.schema.js';
import type { Customer } from './schemas/customer.schema.js';

/**
 * An address form as entered, normalized: text trimmed and blank text null,
 * email lowercased, phone without separators, and id 0 (the "Select" entry)
 * null. Required values may still be null here; `checkCustomerAddress`
 * reports them.
 */
export interface AddressDraft {
  addressType: number | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  countryId: number | null;
  districtId: number | null;
  cityId: number | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
}

/** An address as entered in a form, before `normalizeAddress`. */
export type AddressInput = Partial<AddressDraft>;

const chosen = (id: number | null | undefined): number | null => id || null;

/** The address normalized, as `AddressDraft` says. */
export function normalizeAddress(input: AddressInput): AddressDraft {
  return {
    addressType: input.addressType ?? null,
    fullName: text(input.fullName),
    email: text(input.email)?.toLowerCase() ?? null,
    phone: normalizedPhone(input.phone),
    countryId: chosen(input.countryId),
    districtId: chosen(input.districtId),
    cityId: chosen(input.cityId),
    streetAddress: text(input.streetAddress),
    zipPostalCode: text(input.zipPostalCode),
  };
}

/** The app's form; its `AreaId` is the directory's city. */
export function toAddressDraft(form: CustomerAddressFormDto): AddressDraft {
  return normalizeAddress({
    addressType: form.AddressType,
    fullName: form.FullName,
    email: form.Email,
    phone: form.Phone,
    countryId: form.CountryId,
    districtId: form.DistrictId,
    cityId: form.AreaId,
    streetAddress: form.StreetAddress,
    zipPostalCode: form.ZipPostalCode,
  });
}

/** A saved address's values, whether it was saved before `fullName` or not. */
export function addressValues(address: CustomerAddress): CustomerAddressInput {
  return {
    ...addressText(address),
    email: address.email ?? null,
    phone: address.phone ?? null,
    districtId: address.districtId,
    cityId: address.cityId ?? null,
    zipPostalCode: address.zipPostalCode ?? null,
  };
}

/**
 * The default address: the one chosen, else the oldest (nothing chosen yet,
 * or the chosen one was deleted). Null for an empty address book.
 */
export function defaultAddressIdOf(
  customer: Pick<Customer, 'addresses' | 'defaultAddressId'>,
): number | null {
  const addresses = customer.addresses ?? [];
  const isSaved = addresses.some(
    (address) => address.addressId === customer.defaultAddressId,
  );
  return isSaved
    ? (customer.defaultAddressId ?? null)
    : (addresses[0]?.addressId ?? null);
}
