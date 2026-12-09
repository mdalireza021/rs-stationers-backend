import {
  ADDRESS_TYPES,
  AddressType,
} from '../../directory/address.constants.js';

export { ADDRESS_TYPES };

/**
 * An address in a customer's address book, stored in `customers.addresses`.
 * `firstName`, `lastName` and `area` are legacy fields: saving an address
 * drops them (`fullName` replaced the first two).
 */
export interface CustomerAddress {
  addressId: number;
  addressType?: AddressType;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  email: string | null;
  phone: string | null;
  districtId: number;
  cityId: number | null;
  area?: string | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
  createdAt: Date;
}

export interface CustomerAddressInput {
  addressType: AddressType;
  fullName: string;
  email: string | null;
  phone: string | null;
  districtId: number;
  cityId: number | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
}

export const LEGACY_ADDRESS_FIELDS = ['firstName', 'lastName', 'area'] as const;
