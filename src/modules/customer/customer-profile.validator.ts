import { isEmail, isISO8601 } from 'class-validator';
import type {
  AddressChoices,
  DirectoryEntry,
} from '../directory/interfaces/address-choices.interface.js';
import {
  CUSTOMER_FORM_SETTINGS,
  type CustomerFormSettings,
} from './customer.constants.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

/** Digits only, optionally with a leading `+`, after normalization. */
export const PHONE_PATTERN = /^\+?\d{7,15}$/;
export const PHONE_PATTERN_ERROR =
  'Data.Phone must be 7 to 15 digits, optionally starting with +';

type SettingKey = keyof CustomerFormSettings;

/** Fields a store setting can make required, in form order. */
const REQUIRABLE_FIELDS: readonly {
  field: Exclude<keyof CustomerProfile, 'email' | 'gender' | 'newsletter'>;
  name: string;
  enabled: SettingKey;
  required: SettingKey;
}[] = [
  {
    field: 'firstName',
    name: 'FirstName',
    enabled: 'FirstNameEnabled',
    required: 'FirstNameRequired',
  },
  {
    field: 'lastName',
    name: 'LastName',
    enabled: 'LastNameEnabled',
    required: 'LastNameRequired',
  },
  {
    field: 'dateOfBirth',
    name: 'DateOfBirth',
    enabled: 'DateOfBirthEnabled',
    required: 'DateOfBirthRequired',
  },
  {
    field: 'streetAddress',
    name: 'StreetAddress',
    enabled: 'StreetAddressEnabled',
    required: 'StreetAddressRequired',
  },
  {
    field: 'zipPostalCode',
    name: 'ZipPostalCode',
    enabled: 'ZipPostalCodeEnabled',
    required: 'ZipPostalCodeRequired',
  },
  {
    field: 'area',
    name: 'Area',
    enabled: 'AreaEnabled',
    required: 'AreaRequired',
  },
  {
    field: 'districtId',
    name: 'DistrictId',
    enabled: 'DistrictEnabled',
    required: 'DistrictRequired',
  },
  {
    field: 'cityId',
    name: 'CityId',
    enabled: 'CityEnabled',
    required: 'CityRequired',
  },
  {
    field: 'phone',
    name: 'Phone',
    enabled: 'PhoneEnabled',
    required: 'PhoneRequired',
  },
];

const hasEntry = (entries: readonly DirectoryEntry[], id: number): boolean =>
  entries.some((entry) => entry.id === id);

/**
 * Business rules for a normalized profile (see `toCustomerProfile`), beyond
 * the type checks of the request DTO. `choices` are the address choices for
 * the profile's district (`DirectoryService.addressChoices(profile.districtId)`),
 * so a city must belong to the chosen district. A field that `settings` shows
 * and requires must have a value. Returns every problem, in the same
 * `Data.<Field> ...` style as request validation; an empty list means valid.
 */
export function validateCustomerProfile(
  profile: CustomerProfile,
  choices: AddressChoices,
  now: Date = new Date(),
  settings: Readonly<CustomerFormSettings> = CUSTOMER_FORM_SETTINGS,
): string[] {
  const errors: string[] = [];

  // Email is how customers sign in, so every account needs a valid one.
  if (profile.email === null) {
    errors.push('Data.Email is required');
  } else if (!isEmail(profile.email)) {
    errors.push('Data.Email must be an email');
  }

  for (const { field, name, enabled, required } of REQUIRABLE_FIELDS) {
    if (settings[enabled] && settings[required] && profile[field] === null) {
      errors.push(`Data.${name} is required`);
    }
  }

  if (profile.phone !== null && !PHONE_PATTERN.test(profile.phone)) {
    errors.push(PHONE_PATTERN_ERROR);
  }

  if (profile.dateOfBirth !== null) {
    if (!isISO8601(profile.dateOfBirth, { strict: true })) {
      errors.push('Data.DateOfBirth must be an ISO 8601 date');
    } else if (Date.parse(profile.dateOfBirth) > now.getTime()) {
      errors.push('Data.DateOfBirth must not be in the future');
    }
  }

  if (
    profile.districtId !== null &&
    !hasEntry(choices.districts, profile.districtId)
  ) {
    errors.push('Data.DistrictId must be one of AvailableDistrict');
  }

  if (profile.cityId !== null && !hasEntry(choices.cities, profile.cityId)) {
    errors.push('Data.CityId must be one of AvailableCitys');
  }

  return errors;
}
