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

/** How validation errors name fields: the app's `Data.X` or the admin API's `x`. */
export interface FieldNaming {
  /** The name of a field, from its PascalCase name. */
  field(name: string): string;
  /** What a profile's district must be. */
  districtChoices: string;
  /** What a profile's city must be. */
  cityChoices: string;
  /** The PascalCase name of an address's city: the app calls it the area. */
  areaIdName: 'AreaId' | 'CityId';
  /** What an address's city must be. */
  cityChoicesOfDistrict: string;
}

/** The mobile app's names, as in its request envelope: `Data.Email`. */
export const STOREFRONT_FIELDS: FieldNaming = {
  field: (name) => `Data.${name}`,
  districtChoices: 'one of AvailableDistrict',
  cityChoices: 'one of AvailableCitys',
  areaIdName: 'AreaId',
  cityChoicesOfDistrict: 'a published area of the district',
};

/** The admin API's camelCase names: `email`. */
export const ADMIN_FIELDS: FieldNaming = {
  field: (name) => name.charAt(0).toLowerCase() + name.slice(1),
  districtChoices: 'a published district',
  cityChoices: 'a published city of the district',
  areaIdName: 'CityId',
  cityChoicesOfDistrict: 'a published city of the district',
};

/** Digits only, optionally with a leading `+`, after normalization. */
export const PHONE_PATTERN = /^\+?\d{7,15}$/;
export const phonePatternError = (naming: FieldNaming): string =>
  `${naming.field('Phone')} must be 7 to 15 digits, optionally starting with +`;
export const PHONE_PATTERN_ERROR = phonePatternError(STOREFRONT_FIELDS);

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
 * and requires must have a value. Returns every problem, naming fields as
 * `naming` does (by default the app's `Data.<Field>`, as request
 * validation); an empty list means valid.
 */
export function validateCustomerProfile(
  profile: CustomerProfile,
  choices: AddressChoices,
  now: Date = new Date(),
  settings: Readonly<CustomerFormSettings> = CUSTOMER_FORM_SETTINGS,
  naming: FieldNaming = STOREFRONT_FIELDS,
): string[] {
  const errors: string[] = [];
  const f = (name: string) => naming.field(name);

  // Email is how customers sign in, so every account needs a valid one.
  if (profile.email === null) {
    errors.push(`${f('Email')} is required`);
  } else if (!isEmail(profile.email)) {
    errors.push(`${f('Email')} must be an email`);
  }

  for (const { field, name, enabled, required } of REQUIRABLE_FIELDS) {
    if (settings[enabled] && settings[required] && profile[field] === null) {
      errors.push(`${f(name)} is required`);
    }
  }

  if (profile.phone !== null && !PHONE_PATTERN.test(profile.phone)) {
    errors.push(phonePatternError(naming));
  }

  if (profile.dateOfBirth !== null) {
    if (!isISO8601(profile.dateOfBirth, { strict: true })) {
      errors.push(`${f('DateOfBirth')} must be an ISO 8601 date`);
    } else if (Date.parse(profile.dateOfBirth) > now.getTime()) {
      errors.push(`${f('DateOfBirth')} must not be in the future`);
    }
  }

  if (
    profile.districtId !== null &&
    !hasEntry(choices.districts, profile.districtId)
  ) {
    errors.push(`${f('DistrictId')} must be ${naming.districtChoices}`);
  }

  if (profile.cityId !== null && !hasEntry(choices.cities, profile.cityId)) {
    errors.push(`${f('CityId')} must be ${naming.cityChoices}`);
  }

  return errors;
}
