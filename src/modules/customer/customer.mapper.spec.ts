import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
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
  districtId: 14,
  cityId: 6,
  phone: '+8801700000000',
  newsletter: true,
};

const choices: AddressChoices = {
  districts: [
    { id: 10, name: 'Chattogram' },
    { id: 14, name: 'Dhaka' },
  ],
  cities: [
    { id: 6, name: 'Mirpur' },
    { id: 9, name: 'Tejgaon' },
  ],
};
const noChoices: AddressChoices = { districts: [], cities: [] };

describe('toCustomerInfoDto', () => {
  it('keeps the client contract key order', () => {
    expect(Object.keys(toCustomerInfoDto(profile, choices))).toEqual([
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
      toCustomerInfoDto(
        { ...profile, districtId: null, cityId: null },
        noChoices,
      ),
    ).toMatchObject({
      ...CUSTOMER_FORM_SETTINGS,
      Email: 'jane@example.com',
      FirstName: 'Jane',
      DistrictId: null,
      Newsletter: true,
    });
  });

  it('returns null customer values, but the settings, without a profile', () => {
    const info = toCustomerInfoDto(null, choices);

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

  it('lists the directory choices, marking the saved district and city', () => {
    const info = toCustomerInfoDto(profile, choices);

    expect(info.AvailableDistrict).toEqual([
      {
        Disabled: false,
        Group: null,
        Selected: false,
        Text: 'Chattogram',
        Value: '10',
      },
      {
        Disabled: false,
        Group: null,
        Selected: true,
        Text: 'Dhaka',
        Value: '14',
      },
    ]);
    expect(info.AvailableCitys).toEqual([
      {
        Disabled: false,
        Group: null,
        Selected: true,
        Text: 'Mirpur',
        Value: '6',
      },
      {
        Disabled: false,
        Group: null,
        Selected: false,
        Text: 'Tejgaon',
        Value: '9',
      },
    ]);
  });

  it('selects nothing without saved values, and lists empty choices as []', () => {
    const info = toCustomerInfoDto(null, choices);
    expect(info.AvailableDistrict?.some((o) => o.Selected)).toBe(false);
    expect(info.AvailableCitys?.some((o) => o.Selected)).toBe(false);

    expect(toCustomerInfoDto(null, noChoices)).toMatchObject({
      AvailableDistrict: [],
      AvailableCitys: [],
    });
  });
});

describe('toCustomerProfile', () => {
  it('takes only the customer values, normalized', () => {
    const info = {
      ...toCustomerInfoDto(profile, choices),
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
    expect(toCustomerProfile(toCustomerInfoDto(null, choices))).toEqual({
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
