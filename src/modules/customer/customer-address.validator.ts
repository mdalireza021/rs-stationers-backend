import { isEmail } from 'class-validator';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import type { AddressDraft } from './customer-address.mapper.js';
import {
  PHONE_PATTERN,
  PHONE_PATTERN_ERROR,
} from './customer-profile.validator.js';
import type { CustomerAddressInput } from './schemas/customer-address.schema.js';

/** The address to save, or every rule it breaks. */
export type AddressCheck =
  | { valid: true; address: CustomerAddressInput }
  | { valid: false; errors: string[] };

const required = (field: string): string => `Data.${field} is required`;

/**
 * Business rules for a normalized address (see `toAddressDraft`). `choices`
 * are the address choices for the address's district
 * (`DirectoryService.addressChoices(draft.districtId)`): the district must be
 * published, and so must the city, which must belong to the district. A
 * district with published cities needs one of them. Errors use the same
 * `Data.<Field> ...` style as request validation.
 */
export function checkCustomerAddress(
  draft: AddressDraft,
  choices: AddressChoices,
): AddressCheck {
  const errors: string[] = [];
  const {
    firstName,
    lastName,
    email,
    phone,
    districtId,
    cityId,
    streetAddress,
  } = draft;

  if (firstName === null) errors.push(required('FirstName'));
  if (lastName === null) errors.push(required('LastName'));
  if (email !== null && !isEmail(email)) {
    errors.push('Data.Email must be an email');
  }

  if (phone === null) errors.push(required('Phone'));
  else if (!PHONE_PATTERN.test(phone)) errors.push(PHONE_PATTERN_ERROR);

  if (districtId === null) {
    errors.push(required('DistrictId'));
  } else if (!choices.districts.some((d) => d.id === districtId)) {
    errors.push('Data.DistrictId must be a published district');
  } else if (cityId === null) {
    if (choices.cities.length > 0) errors.push(required('CityId'));
  } else if (!choices.cities.some((c) => c.id === cityId)) {
    errors.push('Data.CityId must be a published city of the district');
  }

  if (streetAddress === null) errors.push(required('StreetAddress'));

  if (
    errors.length > 0 ||
    firstName === null ||
    lastName === null ||
    phone === null ||
    districtId === null ||
    streetAddress === null
  ) {
    return { valid: false, errors };
  }
  return {
    valid: true,
    address: {
      ...draft,
      firstName,
      lastName,
      phone,
      districtId,
      streetAddress,
    },
  };
}
