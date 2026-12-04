import { CUSTOMER_FORM_SETTINGS } from './customer.constants.js';
import { toCustomerInfoDto, toCustomerProfile } from './customer.mapper.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

const profile: CustomerProfile = {
  email: 'jane@example.com',
  gender: 'F',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1995-04-12T00:00:00+06:00',
  streetAddress: 'House 12',
  zipPostalCode: '1216',
  area: 'Mirpur 10',
  districtId: 0,
  cityId: 0,
  phone: '+8801700000000',
  newsletter: true,
};

describe('toCustomerInfoDto', () => {
  it('keeps the client contract key order', () => {
    expect(Object.keys(toCustomerInfoDto(profile))).toEqual([
      'Email',
      'GenderEnabled',
      'Gender',
      'FirstNameEnabled',
      'FirstName',
      'FirstNameRequired',
      'LastNameEnabled',
      'LastName',
      'LastNameRequired',
      'DateOfBirthEnabled',
      'DateOfBirth',
      'DateOfBirthRequired',
      'StreetAddressEnabled',
      'StreetAddressRequired',
      'StreetAddress',
      'ZipPostalCodeEnabled',
      'ZipPostalCodeRequired',
      'ZipPostalCode',
      'AreaEnabled',
      'AreaRequired',
      'Area',
      'DistrictEnabled',
      'DistrictRequired',
      'DistrictId',
      'AvailableDistrict',
      'CityEnabled',
      'CityRequired',
      'CityId',
      'AvailableCitys',
      'PhoneEnabled',
      'PhoneRequired',
      'Phone',
      'NewsletterEnabled',
      'Newsletter',
    ]);
  });

  it('combines the customer values with the store settings', () => {
    expect(
      toCustomerInfoDto({ ...profile, districtId: null, cityId: null }),
    ).toMatchObject({
      ...CUSTOMER_FORM_SETTINGS,
      Email: 'jane@example.com',
      FirstName: 'Jane',
      DistrictId: null,
      Newsletter: true,
    });
  });

  it('returns null customer values, but the settings, without a profile', () => {
    const info = toCustomerInfoDto(null);

    expect(info).toMatchObject(CUSTOMER_FORM_SETTINGS);
    for (const key of [
      'Email',
      'Gender',
      'FirstName',
      'LastName',
      'DateOfBirth',
      'StreetAddress',
      'ZipPostalCode',
      'Area',
      'DistrictId',
      'CityId',
      'Phone',
      'Newsletter',
    ] as const) {
      expect(info[key]).toBeNull();
    }
  });

  it('copies the lists, so callers cannot change the settings', () => {
    toCustomerInfoDto(null).AvailableCitys![0].Text = 'Changed';
    expect(toCustomerInfoDto(null).AvailableCitys![0].Text).toBe('Mirpur');
  });
});

it('marks the saved district and city as selected', () => {
  expect(toCustomerInfoDto(profile).AvailableCitys).toEqual([
    {
      Disabled: false,
      Group: null,
      Selected: true,
      Text: 'Mirpur',
      Value: '0',
    },
  ]);
  expect(toCustomerInfoDto(null).AvailableDistrict?.[0].Selected).toBe(false);
  expect(
    toCustomerInfoDto({ ...profile, districtId: 3 }).AvailableDistrict?.[0]
      .Selected,
  ).toBe(false);
});

describe('toCustomerProfile', () => {
  it('takes only the customer values, normalized', () => {
    const info = {
      ...toCustomerInfoDto(profile),
      Email: '  Jane@Example.COM ',
      FirstName: '  Jane ',
      Area: '   ',
      Phone: ' +880 1700-000 (000) ',
      FirstNameRequired: false,
      AvailableDistrict: [],
    };

    expect(toCustomerProfile(info)).toEqual({
      ...profile,
      area: null,
      // District and city are turned off in the store settings.
      districtId: null,
      cityId: null,
    });
  });

  it('keeps nulls', () => {
    expect(toCustomerProfile(toCustomerInfoDto(null))).toEqual({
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
  });
});
