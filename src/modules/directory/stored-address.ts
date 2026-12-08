import { AddressType } from './address.constants.js';

/**
 * The parts of a saved or ordered address that changed shape. Records saved
 * before `fullName` have `firstName`, `lastName` and a typed `area` instead.
 */
export interface StoredAddressText {
  addressType?: AddressType | null;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  area?: string | null;
  streetAddress?: string | null;
}

const joined = (
  parts: readonly (string | null | undefined)[],
  separator: string,
): string | null => parts.filter(Boolean).join(separator) || null;

/**
 * Reads old and new records alike. The old typed area goes onto the street,
 * so nothing a courier needs is lost.
 */
export function addressText(address: StoredAddressText): {
  addressType: AddressType;
  fullName: string;
  streetAddress: string | null;
} {
  return {
    addressType: address.addressType ?? AddressType.Home,
    fullName:
      address.fullName ??
      joined([address.firstName, address.lastName], ' ') ??
      '',
    streetAddress: joined([address.streetAddress, address.area], ', '),
  };
}
