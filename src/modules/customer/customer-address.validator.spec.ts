import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import {
  type AddressDraft,
  toAddressDraft,
} from './customer-address.mapper.js';
import { checkCustomerAddress } from './customer-address.validator.js';
import { ADMIN_FIELDS } from './customer-profile.validator.js';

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
/** A district without published cities. */
const bandarban: AddressChoices = { ...dhaka, cities: [] };

const draft = (change: Partial<AddressDraft> = {}): AddressDraft => ({
  firstName: 'Jane',
  lastName: 'Doe',
  email: null,
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  area: null,
  streetAddress: 'House 12, Road 5',
  zipPostalCode: null,
  ...change,
});

describe('toAddressDraft', () => {
  it('trims text, turns blanks into null, lowercases the email and strips phone separators', () => {
    expect(
      toAddressDraft({
        FirstName: ' Jane ',
        LastName: 'Doe',
        Email: ' JANE@Example.com ',
        Phone: '+880 1700-000.000',
        DistrictId: 14,
        CityId: null,
        Area: '   ',
        StreetAddress: ' House 12 ',
      }),
    ).toEqual({
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
      phone: '+8801700000000',
      districtId: 14,
      cityId: null,
      area: null,
      streetAddress: 'House 12',
      zipPostalCode: null,
    });
  });
});

describe('checkCustomerAddress', () => {
  it('accepts a complete address', () => {
    expect(checkCustomerAddress(draft(), dhaka)).toEqual({
      valid: true,
      address: draft(),
    });
  });

  it('accepts a district without cities and no city', () => {
    expect(
      checkCustomerAddress(draft({ districtId: 20, cityId: null }), bandarban),
    ).toMatchObject({ valid: true });
  });

  it('reports every missing required value', () => {
    expect(
      checkCustomerAddress(
        draft({
          firstName: null,
          lastName: null,
          phone: null,
          districtId: null,
          cityId: null,
          streetAddress: null,
        }),
        { districts: dhaka.districts, cities: [] },
      ),
    ).toEqual({
      valid: false,
      errors: [
        'Data.FirstName is required',
        'Data.LastName is required',
        'Data.Phone is required',
        'Data.DistrictId is required',
        'Data.StreetAddress is required',
      ],
    });
  });

  it('requires a city when the district has cities', () => {
    expect(checkCustomerAddress(draft({ cityId: null }), dhaka)).toEqual({
      valid: false,
      errors: ['Data.CityId is required'],
    });
  });

  it('rejects a bad email and phone', () => {
    expect(
      checkCustomerAddress(draft({ email: 'nope', phone: '12ab' }), dhaka),
    ).toEqual({
      valid: false,
      errors: [
        'Data.Email must be an email',
        'Data.Phone must be 7 to 15 digits, optionally starting with +',
      ],
    });
  });

  it('rejects an unpublished district, and a city of another district', () => {
    expect(checkCustomerAddress(draft({ districtId: 99 }), dhaka)).toEqual({
      valid: false,
      errors: ['Data.DistrictId must be a published district'],
    });
    expect(checkCustomerAddress(draft({ cityId: 11 }), dhaka)).toEqual({
      valid: false,
      errors: ['Data.CityId must be a published city of the district'],
    });
  });

  it('names fields as the admin API does when asked', () => {
    expect(
      checkCustomerAddress(
        draft({ firstName: null, phone: '12', cityId: 11 }),
        dhaka,
        ADMIN_FIELDS,
      ),
    ).toEqual({
      valid: false,
      errors: [
        'firstName is required',
        'phone must be 7 to 15 digits, optionally starting with +',
        'cityId must be a published city of the district',
      ],
    });
  });
});
