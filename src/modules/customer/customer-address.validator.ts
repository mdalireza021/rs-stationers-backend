import { isEmail } from 'class-validator';
import {
  ADDRESS_TYPES,
  AddressType,
  STORE_COUNTRY,
} from '../directory/address.constants.js';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import type { AddressSettings } from '../settings/setting-groups.js';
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
 * published, and so must the area, which must belong to the district. A
 * district with published areas needs one of them. `settings` say which
 * fields are required; a field the store does not show is dropped. Errors
 * name fields as `naming` does, by default the app's `Data.<Field>`.
 */
export function checkCustomerAddress(
  draft: AddressDraft,
  choices: AddressChoices,
  settings: AddressSettings,
  naming: FieldNaming = STOREFRONT_FIELDS,
): AddressCheck {
  const errors: string[] = [];
  const f = (name: string) => naming.field(name);
  const required = (name: string): string => `${f(name)} is required`;
  const addressType: number = draft.addressType ?? AddressType.Home;
  const email = settings.addressEmailEnabled ? draft.email : null;
  const phone = settings.addressPhoneEnabled ? draft.phone : null;
  const zipPostalCode = settings.addressZipEnabled ? draft.zipPostalCode : null;
  const { fullName, countryId, districtId, cityId, streetAddress } = draft;

  if (!ADDRESS_TYPES.includes(addressType)) {
    errors.push(
      `${f('AddressType')} must be 1 (Home), 2 (Office) or 3 (Other)`,
    );
  }
  if (fullName === null) errors.push(required('FullName'));

  if (email === null) {
    if (settings.addressEmailEnabled && settings.addressEmailRequired) {
      errors.push(required('Email'));
    }
  } else if (!isEmail(email)) {
    errors.push(`${f('Email')} must be an email`);
  }

  if (phone === null) {
    if (settings.addressPhoneEnabled && settings.addressPhoneRequired) {
      errors.push(required('Phone'));
    }
  } else if (!PHONE_PATTERN.test(phone)) {
    errors.push(phonePatternError(naming));
  }

  if (countryId !== null && countryId !== STORE_COUNTRY.id) {
    errors.push(`${f('CountryId')} must be ${STORE_COUNTRY.id}`);
  }

  const area = f(naming.areaIdName);
  if (districtId === null) {
    errors.push(required('DistrictId'));
  } else if (!choices.districts.some((d) => d.id === districtId)) {
    errors.push(`${f('DistrictId')} must be a published district`);
  } else if (cityId === null) {
    if (choices.cities.length > 0) errors.push(`${area} is required`);
  } else if (!choices.cities.some((c) => c.id === cityId)) {
    errors.push(`${area} must be ${naming.cityChoicesOfDistrict}`);
  }

  if (streetAddress === null && settings.addressStreetRequired) {
    errors.push(required('StreetAddress'));
  }
  if (
    zipPostalCode === null &&
    settings.addressZipEnabled &&
    settings.addressZipRequired
  ) {
    errors.push(required('ZipPostalCode'));
  }

  if (errors.length > 0 || fullName === null || districtId === null) {
    return { valid: false, errors };
  }
  return {
    valid: true,
    address: {
      addressType,
      fullName,
      email,
      phone,
      districtId,
      cityId,
      streetAddress,
      zipPostalCode,
    },
  };
}
