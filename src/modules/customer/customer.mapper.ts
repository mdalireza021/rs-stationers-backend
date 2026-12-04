import type {
  AddressChoices,
  DirectoryEntry,
} from '../directory/interfaces/address-choices.interface.js';
import { CUSTOMER_FORM_SETTINGS } from './customer.constants.js';
import type { CustomerAddressOptionDto } from './dto/customer-address-option.dto.js';
import type { CustomerInfoDto } from './dto/customer-info.dto.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

const EMPTY_PROFILE: Readonly<CustomerProfile> = Object.freeze({
  email: null,
  gender: null,
  firstName: null,
  lastName: null,
  dateOfBirth: null,
  streetAddress: null,
  zipPostalCode: null,
  area: null,
  districtId: null,
  cityId: null,
  phone: null,
  newsletter: null,
});

/**
 * Builds the `CustomerInfoDto` the mobile app expects: the customer's values
 * (all null without a profile) combined with the store's form settings and
 * the district and city lists (see `DirectoryService.addressChoices`). Key
 * order follows the client contract.
 */
export function toCustomerInfoDto(
  profile: CustomerProfile | null,
  choices: AddressChoices,
): CustomerInfoDto {
  const p = profile ?? EMPTY_PROFILE;
  const s = CUSTOMER_FORM_SETTINGS;

  return {
    Email: p.email,
    GenderEnabled: s.GenderEnabled,
    Gender: p.gender,
    FirstNameEnabled: s.FirstNameEnabled,
    FirstName: p.firstName,
    FirstNameRequired: s.FirstNameRequired,
    LastNameEnabled: s.LastNameEnabled,
    LastName: p.lastName,
    LastNameRequired: s.LastNameRequired,
    DateOfBirthEnabled: s.DateOfBirthEnabled,
    DateOfBirth: p.dateOfBirth,
    DateOfBirthRequired: s.DateOfBirthRequired,
    StreetAddressEnabled: s.StreetAddressEnabled,
    StreetAddressRequired: s.StreetAddressRequired,
    StreetAddress: p.streetAddress,
    ZipPostalCodeEnabled: s.ZipPostalCodeEnabled,
    ZipPostalCodeRequired: s.ZipPostalCodeRequired,
    ZipPostalCode: p.zipPostalCode,
    AreaEnabled: s.AreaEnabled,
    AreaRequired: s.AreaRequired,
    Area: p.area,
    DistrictEnabled: s.DistrictEnabled,
    DistrictRequired: s.DistrictRequired,
    DistrictId: p.districtId,
    AvailableDistrict: toOptions(choices.districts, p.districtId),
    CityEnabled: s.CityEnabled,
    CityRequired: s.CityRequired,
    CityId: p.cityId,
    AvailableCitys: toOptions(choices.cities, p.cityId),
    PhoneEnabled: s.PhoneEnabled,
    PhoneRequired: s.PhoneRequired,
    Phone: p.phone,
    NewsletterEnabled: s.NewsletterEnabled,
    Newsletter: p.newsletter,
  };
}

/** A dropdown list of directory entries, marking the saved one `Selected`. */
function toOptions(
  entries: readonly DirectoryEntry[],
  selectedId: number | null,
): CustomerAddressOptionDto[] {
  return entries.map((entry) => ({
    Disabled: false,
    Group: null,
    Selected: entry.id === selectedId,
    Text: entry.name,
    Value: String(entry.id),
  }));
}

/** Trimmed text, or null when blank. */
export function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * A phone number without spaces, `-`, `(`, `)` and `.`, so uniqueness checks
 * and the pattern compare like with like; null when blank.
 */
export function normalizedPhone(
  value: string | null | undefined,
): string | null {
  return text(value)?.replace(/[\s\-().]/g, '') || null;
}

/** A field's value, or null when the store has the field turned off. */
function ifEnabled<T>(enabled: boolean | null, value: T | null): T | null {
  return enabled === false ? null : value;
}

/**
 * Takes the customer's own values from a submitted form, normalized:
 * - text is trimmed, and blank text is stored as null;
 * - email is lowercased, and phone loses spaces, `-`, `(`, `)` and `.`, so
 *   uniqueness checks compare like with like;
 * - fields the store has turned off (`*Enabled: false`) are stored as null.
 *
 * The `*Enabled` / `*Required` flags and the lists the client echoes back are
 * ignored: they are store settings, not customer data.
 */
export function toCustomerProfile(info: CustomerInfoDto): CustomerProfile {
  const s = CUSTOMER_FORM_SETTINGS;
  const phone = normalizedPhone(info.Phone);

  return {
    email: text(info.Email)?.toLowerCase() ?? null,
    gender: ifEnabled(s.GenderEnabled, text(info.Gender)),
    firstName: ifEnabled(s.FirstNameEnabled, text(info.FirstName)),
    lastName: ifEnabled(s.LastNameEnabled, text(info.LastName)),
    dateOfBirth: ifEnabled(s.DateOfBirthEnabled, text(info.DateOfBirth)),
    streetAddress: ifEnabled(s.StreetAddressEnabled, text(info.StreetAddress)),
    zipPostalCode: ifEnabled(s.ZipPostalCodeEnabled, text(info.ZipPostalCode)),
    area: ifEnabled(s.AreaEnabled, text(info.Area)),
    districtId: ifEnabled(s.DistrictEnabled, info.DistrictId),
    cityId: ifEnabled(s.CityEnabled, info.CityId),
    phone: ifEnabled(s.PhoneEnabled, phone),
    newsletter: ifEnabled(s.NewsletterEnabled, info.Newsletter),
  };
}
