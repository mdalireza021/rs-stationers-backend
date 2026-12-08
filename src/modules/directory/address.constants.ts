/** What kind of place an address is. */
export enum AddressType {
  Home = 1,
  Office = 2,
  Other = 3,
}

export const ADDRESS_TYPES: readonly AddressType[] = [
  AddressType.Home,
  AddressType.Office,
  AddressType.Other,
];

/** The one country the store delivers to; its id is the one the apps know. */
export const STORE_COUNTRY = Object.freeze({ id: 19, name: 'Bangladesh' });

export const SELECT_COUNTRY_TEXT = 'Select Country';
export const SELECT_DISTRICT_TEXT = 'Select District';
export const SELECT_AREA_TEXT = 'Select Area';
