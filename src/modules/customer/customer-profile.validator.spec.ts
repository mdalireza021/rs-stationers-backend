import { validateCustomerProfile } from './customer-profile.validator.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';

const valid: CustomerProfile = {
  email: 'jane@example.com',
  gender: null,
  firstName: null,
  lastName: null,
  dateOfBirth: '1995-04-12T00:00:00+06:00',
  streetAddress: null,
  zipPostalCode: null,
  area: null,
  districtId: 0,
  cityId: 0,
  phone: '+8801700000000',
  newsletter: null,
};
const now = new Date('2026-12-04T12:00:00Z');

describe('validateCustomerProfile', () => {
  it('accepts a valid profile, and one with only an email', () => {
    expect(validateCustomerProfile(valid, now)).toEqual([]);
    expect(
      validateCustomerProfile(
        {
          ...valid,
          dateOfBirth: null,
          districtId: null,
          cityId: null,
          phone: null,
        },
        now,
      ),
    ).toEqual([]);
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
    expect(validateCustomerProfile({ ...valid, ...change }, now)).toEqual([
      error,
    ]);
  });

  it('reports every problem at once', () => {
    expect(
      validateCustomerProfile(
        { ...valid, email: null, phone: 'x', districtId: 7 },
        now,
      ),
    ).toHaveLength(3);
  });
});
