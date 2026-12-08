import type { CustomerAddressOptionDto } from '../customer/dto/customer-address-option.dto.js';
import type { AddressSettings } from '../settings/setting-groups.js';
import {
  AddressType,
  SELECT_AREA_TEXT,
  SELECT_COUNTRY_TEXT,
  SELECT_DISTRICT_TEXT,
  STORE_COUNTRY,
} from './address.constants.js';
import type { AddressModelDto } from './dto/address-model.dto.js';
import type { DirectoryEntry } from './interfaces/address-choices.interface.js';

/** The values of an address; a blank form has none. */
export interface AddressModelValues {
  addressType: AddressType;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  districtId: number | null;
  cityId: number | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
}

export const BLANK_ADDRESS: Readonly<AddressModelValues> = Object.freeze({
  addressType: AddressType.Home,
  fullName: null,
  email: null,
  phone: null,
  districtId: null,
  cityId: null,
  streetAddress: null,
  zipPostalCode: null,
});

/**
 * A dropdown list: the "Select" entry, then the entries. Exactly one is
 * `Selected`: the chosen entry, or "Select" when it is not among them.
 */
export function selectList(
  placeholder: string,
  entries: readonly DirectoryEntry[],
  selectedId: number | null,
): CustomerAddressOptionDto[] {
  const option = (
    value: number,
    text: string,
    selected: boolean,
  ): CustomerAddressOptionDto => ({
    Disabled: false,
    Group: null,
    Selected: selected,
    Text: text,
    Value: String(value),
  });
  const known = entries.some((entry) => entry.id === selectedId);
  return [
    option(0, placeholder, !known),
    ...entries.map((entry) =>
      option(entry.id, entry.name, entry.id === selectedId),
    ),
  ];
}

export const areaList = (
  areas: readonly DirectoryEntry[],
  selectedId: number | null,
): CustomerAddressOptionDto[] =>
  selectList(SELECT_AREA_TEXT, areas, selectedId);

/** The model of one address. `areas` are those of the address's district. */
export function toAddressModel(
  id: number,
  isDefault: boolean,
  values: AddressModelValues,
  districts: readonly DirectoryEntry[],
  areas: readonly DirectoryEntry[],
  settings: AddressSettings,
): AddressModelDto {
  const nameOf = (entries: readonly DirectoryEntry[], entryId: number | null) =>
    entries.find((entry) => entry.id === entryId)?.name ?? null;
  return {
    Id: id,
    IsDefaultAddress: isDefault,
    AddressType: values.addressType,
    FullName: values.fullName,
    Email: values.email,
    EmailEnabled: settings.addressEmailEnabled,
    EmailRequired:
      settings.addressEmailEnabled && settings.addressEmailRequired,
    Phone: values.phone,
    PhoneEnabled: settings.addressPhoneEnabled,
    PhoneRequired:
      settings.addressPhoneEnabled && settings.addressPhoneRequired,
    CountryId: STORE_COUNTRY.id,
    CountryName: STORE_COUNTRY.name,
    EnableCountry: settings.addressCountryEnabled,
    AvailableCountries: selectList(
      SELECT_COUNTRY_TEXT,
      [STORE_COUNTRY],
      STORE_COUNTRY.id,
    ),
    DistrictId: values.districtId,
    DistrictName: nameOf(districts, values.districtId),
    AvailableDistricts: selectList(
      SELECT_DISTRICT_TEXT,
      districts,
      values.districtId,
    ),
    AreaId: values.cityId,
    AreaName: nameOf(areas, values.cityId),
    AvailableAreas: areaList(areas, values.cityId),
    StreetAddress: values.streetAddress,
    StreetAddressRequired: settings.addressStreetRequired,
    ZipPostalCode: values.zipPostalCode,
    ZipPostalCodeEnabled: settings.addressZipEnabled,
    ZipPostalCodeRequired:
      settings.addressZipEnabled && settings.addressZipRequired,
  };
}
