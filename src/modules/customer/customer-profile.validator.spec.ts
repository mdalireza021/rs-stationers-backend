import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import {
  ADMIN_FIELDS,
  validateCustomerProfile,
} from './customer-profile.validator.js';
import { CUSTOMER_FORM_SETTINGS } from './customer.constants.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

/** Every district, and the cities of the profile's district (Dhaka). */
const choices: AddressChoices = {
  districts: [
    { id: 14, name: 'Dhaka' },
    { id: 10, name: 'Chattogram' },
  ],
  cities: [{ id: 6, name: 'Mirpur' }],
};

const valid: CustomerProfile = {
  email: 'jane@example.com',
  gender: null,
  firstName: 'Jane',
  lastName: 'Rahman',
  dateOfBirth: '1995-04-12T00:00:00+06:00',
  streetAddress: null,
  zipPostalCode: null,
  area: null,
  districtId: 14,
  cityId: 6,
  phone: '+8801700000000',
  newsletter: null,
};
const now = new Date('2026-12-04T12:00:00Z');

describe('validateCustomerProfile', () => {
  it('accepts a valid profile, and one with only the required fields', () => {
    expect(validateCustomerProfile(valid, choices, now)).toEqual([]);
    expect(
      validateCustomerProfile(
        {
          ...valid,
          dateOfBirth: null,
          streetAddress: null,
          zipPostalCode: null,
          area: null,
          districtId: null,
          cityId: null,
        },
        choices,
        now,
      ),
    ).toEqual([]);
  });

  it('requires the first name, the last name and the phone', () => {
    expect(
      validateCustomerProfile(
        { ...valid, firstName: null, lastName: null, phone: null },
        choices,
        now,
      ),
    ).toEqual([
      'Data.FirstName is required',
      'Data.LastName is required',
      'Data.Phone is required',
    ]);
  });

  it('requires what the settings show and require, and nothing hidden', () => {
    const settings = {
      ...CUSTOMER_FORM_SETTINGS,
      DateOfBirthRequired: true,
      AreaRequired: true,
      PhoneEnabled: false,
    };

    expect(
      validateCustomerProfile(
        { ...valid, dateOfBirth: null, area: null, phone: null },
        choices,
        now,
        settings,
      ),
    ).toEqual(['Data.DateOfBirth is required', 'Data.Area is required']);
  });

  it.each<[string, Partial<CustomerProfile>, string]>([
    ['a missing email', { email: null }, 'Data.Email is required'],
    ['an invalid email', { email: 'jane' }, 'Data.Email must be an email'],
    [
      'a phone with letters',
      { phone: '+880ABC' },
      'Data.Phone must be 7 to 15 digits, optionally starting with +',
    ],
    [
      'a too short phone',
      { phone: '12345' },
      'Data.Phone must be 7 to 15 digits, optionally starting with +',
    ],
    [
      'a date of birth that is not a date',
      { dateOfBirth: 'banana' },
      'Data.DateOfBirth must be an ISO 8601 date',
    ],
    [
      'an impossible date',
      { dateOfBirth: '1995-02-30' },
      'Data.DateOfBirth must be an ISO 8601 date',
    ],
    [
      'a date of birth in the future',
      { dateOfBirth: '2026-12-05T00:00:00Z' },
      'Data.DateOfBirth must not be in the future',
    ],
    [
      'an unknown district',
      { districtId: 999 },
      'Data.DistrictId must be one of AvailableDistrict',
    ],
    [
      'a negative city',
      { cityId: -5 },
      'Data.CityId must be one of AvailableCitys',
    ],
  ])('rejects %s', (_case, change, error) => {
    expect(
      validateCustomerProfile({ ...valid, ...change }, choices, now),
    ).toEqual([error]);
  });

  it('rejects a city outside the chosen district, or without a district', () => {
    // The choices for a district list only its own cities.
    expect(
      validateCustomerProfile(
        { ...valid, districtId: 10, cityId: 6 },
        { ...choices, cities: [{ id: 40, name: 'Agrabad' }] },
        now,
      ),
    ).toEqual(['Data.CityId must be one of AvailableCitys']);
    expect(
      validateCustomerProfile(
        { ...valid, districtId: null },
        { ...choices, cities: [] },
        now,
      ),
    ).toEqual(['Data.CityId must be one of AvailableCitys']);
  });

  it('reports every problem at once', () => {
    expect(
      validateCustomerProfile(
        { ...valid, email: null, phone: 'x', districtId: 7 },
        choices,
        now,
      ),
    ).toHaveLength(3);
  });

  it('names fields as the admin API does when asked', () => {
    expect(
      validateCustomerProfile(
        {
          ...valid,
          email: null,
          firstName: null,
          phone: 'x',
          dateOfBirth: 'soon',
          districtId: 7,
          cityId: 40,
        },
        choices,
        now,
        CUSTOMER_FORM_SETTINGS,
        ADMIN_FIELDS,
      ),
    ).toEqual([
      'email is required',
      'firstName is required',
      'phone must be 7 to 15 digits, optionally starting with +',
      'dateOfBirth must be an ISO 8601 date',
      'districtId must be a published district',
      'cityId must be a published city of the district',
    ]);
  });
});
