import { isEmail } from 'class-validator';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import type { AddressDraft } from './customer-address.mapper.js';
import {
  type FieldNaming,
  PHONE_PATTERN,
  phonePatternError,
  STOREFRONT_FIELDS,
} from './customer-profile.validator.js';
import type { CustomerAddressInput } from './schemas/customer-address.schema.js';

/** The address to save, or every rule it breaks. */
export type AddressCheck =
  | { valid: true; address: CustomerAddressInput }
  | { valid: false; errors: string[] };

/**
 * Business rules for a normalized address (see `toAddressDraft`). `choices`
 * are the address choices for the address's district
 * (`DirectoryService.addressChoices(draft.districtId)`): the district must be
 * published, and so must the city, which must belong to the district. A
 * district with published cities needs one of them. Errors name fields as
 * `naming` does, by default the app's `Data.<Field>`.
 */
export function checkCustomerAddress(
  draft: AddressDraft,
  choices: AddressChoices,
  naming: FieldNaming = STOREFRONT_FIELDS,
): AddressCheck {
  const errors: string[] = [];
  const f = (name: string) => naming.field(name);
  const required = (name: string): string => `${f(name)} is required`;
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
    errors.push(`${f('Email')} must be an email`);
  }

  if (phone === null) errors.push(required('Phone'));
  else if (!PHONE_PATTERN.test(phone)) errors.push(phonePatternError(naming));

  if (districtId === null) {
    errors.push(required('DistrictId'));
  } else if (!choices.districts.some((d) => d.id === districtId)) {
    errors.push(`${f('DistrictId')} must be a published district`);
  } else if (cityId === null) {
    if (choices.cities.length > 0) errors.push(required('CityId'));
  } else if (!choices.cities.some((c) => c.id === cityId)) {
    errors.push(`${f('CityId')} must be a published city of the district`);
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
