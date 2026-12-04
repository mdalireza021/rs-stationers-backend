import { isEmail, isISO8601 } from 'class-validator';
import type {
  AddressChoices,
  DirectoryEntry,
} from '../directory/interfaces/address-choices.interface.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

/** Digits only, optionally with a leading `+`, after normalization. */
export const PHONE_PATTERN = /^\+?\d{7,15}$/;
export const PHONE_PATTERN_ERROR =
  'Data.Phone must be 7 to 15 digits, optionally starting with +';

const hasEntry = (entries: readonly DirectoryEntry[], id: number): boolean =>
  entries.some((entry) => entry.id === id);

/**
 * Business rules for a normalized profile (see `toCustomerProfile`), beyond
 * the type checks of the request DTO. `choices` are the address choices for
 * the profile's district (`DirectoryService.addressChoices(profile.districtId)`),
 * so a city must belong to the chosen district. Returns every problem, in the
 * same `Data.<Field> ...` style as request validation; an empty list means
 * valid.
 */
export function validateCustomerProfile(
  profile: CustomerProfile,
  choices: AddressChoices,
  now: Date = new Date(),
): string[] {
  const errors: string[] = [];

  // Email is how customers sign in, so every account needs a valid one.
  if (profile.email === null) {
    errors.push('Data.Email is required');
  } else if (!isEmail(profile.email)) {
    errors.push('Data.Email must be an email');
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
