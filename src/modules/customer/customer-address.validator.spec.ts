import { AddressType } from '../directory/address.constants.js';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import { addressText } from '../directory/stored-address.js';
import {
  ADDRESS_SETTINGS,
  type AddressSettings,
} from '../settings/setting-groups.js';
import {
  type AddressDraft,
  defaultAddressIdOf,
  toAddressDraft,
} from './customer-address.mapper.js';
import { checkCustomerAddress } from './customer-address.validator.js';
import { ADMIN_FIELDS } from './customer-profile.validator.js';
import type { CustomerAddress } from './schemas/customer-address.schema.js';

const dhaka: AddressChoices = {
  districts: [
    { id: 14, name: 'Dhaka' },
    { id: 20, name: 'Bandarban' },
  ],
  cities: [
    { id: 6, name: 'Mirpur' },
    { id: 4, name: 'Gulshan' },
  ],
};
/** A district without published areas. */
const bandarban: AddressChoices = { ...dhaka, cities: [] };
const defaults: AddressSettings = { ...ADDRESS_SETTINGS.defaults };

const draft = (change: Partial<AddressDraft> = {}): AddressDraft => ({
  addressType: 2,
  fullName: 'Jane Doe',
  email: null,
  phone: '+8801700000000',
  countryId: 19,
  districtId: 14,
  cityId: 6,
  streetAddress: 'House 12, Road 5',
  zipPostalCode: null,
  ...change,
});

const errorsOf = (
  change: Partial<AddressDraft>,
  settings: Partial<AddressSettings> = {},
  choices: AddressChoices = dhaka,
): string[] => {
  const check = checkCustomerAddress(draft(change), choices, {
    ...defaults,
    ...settings,
  });
  return check.valid ? [] : check.errors;
};

describe('toAddressDraft', () => {
  it('normalizes text and phone, and reads id 0 as not chosen', () => {
    expect(
      toAddressDraft({
        FullName: ' Jane Doe ',
        Email: ' JANE@Example.com ',
        Phone: '+880 1700-000.000',
        CountryId: 0,
        DistrictId: 14,
        AreaId: 0,
        StreetAddress: ' House 12 ',
        ZipPostalCode: '   ',
      }),
    ).toEqual({
      addressType: null,
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      phone: '+8801700000000',
      countryId: null,
      districtId: 14,
      cityId: null,
      streetAddress: 'House 12',
      zipPostalCode: null,
    });
  });
});

describe('checkCustomerAddress', () => {
  it('accepts a complete address, a Home when no type is given', () => {
    expect(
      checkCustomerAddress(draft({ addressType: null }), dhaka, defaults),
    ).toEqual({
      valid: true,
      address: {
        addressType: AddressType.Home,
        fullName: 'Jane Doe',
        email: null,
        phone: '+8801700000000',
        districtId: 14,
        cityId: 6,
        streetAddress: 'House 12, Road 5',
        zipPostalCode: null,
      },
    });
  });

  it.each([1, 2, 3])('accepts address type %i', (addressType) => {
    expect(errorsOf({ addressType })).toEqual([]);
  });

  it.each([0, 4])('rejects address type %i', (addressType) => {
    expect(errorsOf({ addressType })).toEqual([
      'Data.AddressType must be 1 (Home), 2 (Office) or 3 (Other)',
    ]);
  });

  it('reports every missing required value', () => {
    expect(
      errorsOf({
        fullName: null,
        phone: null,
        districtId: null,
        cityId: null,
        streetAddress: null,
      }),
    ).toEqual([
      'Data.FullName is required',
      'Data.Phone is required',
      'Data.DistrictId is required',
      'Data.StreetAddress is required',
    ]);
  });

  it('requires an area only when the district has areas', () => {
    expect(errorsOf({ cityId: null })).toEqual(['Data.AreaId is required']);
    expect(errorsOf({ districtId: 20, cityId: null }, {}, bandarban)).toEqual(
      [],
    );
  });

  it('rejects a bad email, phone and country', () => {
    expect(errorsOf({ email: 'nope', phone: '12ab', countryId: 1 })).toEqual([
      'Data.Email must be an email',
      'Data.Phone must be 7 to 15 digits, optionally starting with +',
      'Data.CountryId must be 19',
    ]);
  });

  it('rejects an unpublished district, and an area of another district', () => {
    expect(errorsOf({ districtId: 99 })).toEqual([
      'Data.DistrictId must be a published district',
    ]);
    expect(errorsOf({ cityId: 11 })).toEqual([
      'Data.AreaId must be a published area of the district',
    ]);
  });

  it('requires what the settings require', () => {
    expect(
      errorsOf({}, { addressEmailRequired: true, addressZipRequired: true }),
    ).toEqual(['Data.Email is required', 'Data.ZipPostalCode is required']);
    expect(
      errorsOf(
        { phone: null, streetAddress: null },
        { addressPhoneRequired: false, addressStreetRequired: false },
      ),
    ).toEqual([]);
  });

  it('drops, and does not check, the fields the store does not show', () => {
    expect(
      checkCustomerAddress(
        draft({ email: 'nope', phone: 'x', zipPostalCode: '1216' }),
        dhaka,
        {
          ...defaults,
          addressEmailEnabled: false,
          addressEmailRequired: true,
          addressPhoneEnabled: false,
          addressZipEnabled: false,
        },
      ),
    ).toMatchObject({
      valid: true,
      address: { email: null, phone: null, zipPostalCode: null },
    });
  });

  it('names fields as the admin API does when asked', () => {
    expect(
      checkCustomerAddress(
        draft({ fullName: null, phone: '12', cityId: 11 }),
        dhaka,
        defaults,
        ADMIN_FIELDS,
      ),
    ).toEqual({
      valid: false,
      errors: [
        'fullName is required',
        'phone must be 7 to 15 digits, optionally starting with +',
        'cityId must be a published city of the district',
      ],
    });
  });
});

describe('addressText', () => {
  it('reads an old record, keeping its typed area on the street', () => {
    expect(
      addressText({
        firstName: 'Jane',
        lastName: 'Doe',
        area: 'Mirpur 10',
        streetAddress: 'House 12',
      }),
    ).toEqual({
      addressType: AddressType.Home,
      fullName: 'Jane Doe',
      streetAddress: 'House 12, Mirpur 10',
    });
  });
});

describe('defaultAddressIdOf', () => {
  const addresses = [{ addressId: 2 }, { addressId: 3 }] as CustomerAddress[];

  it('is the chosen address, else the oldest', () => {
    expect(defaultAddressIdOf({ addresses, defaultAddressId: 3 })).toBe(3);
    expect(defaultAddressIdOf({ addresses })).toBe(2);
    // The chosen one was deleted.
    expect(defaultAddressIdOf({ addresses, defaultAddressId: 1 })).toBe(2);
    expect(defaultAddressIdOf({ addresses: [] })).toBeNull();
  });
});
