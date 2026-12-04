import type { CustomerLoginDataDto } from './dto/customer-login-response.dto.js';

/**
 * Sample login data returned until customers are authenticated against
 * MongoDB. Treat as read-only: `CustomerService` hands out copies.
 */
export const SAMPLE_CUSTOMER_LOGIN_DATA: Readonly<CustomerLoginDataDto> =
  Object.freeze({
    CustomerInfo: {
      Email: 'filip.mitrovic@intelisale.com',
      UsernamesEnabled: false,
      Username: 'filip.mitrovic@intelisale.com',
      GenderEnabled: true,
      Gender: '',
      FirstNameEnabled: true,
      FirstName: 'Filip',
      FirstNameRequired: true,
      LastNameEnabled: true,
      LastName: 'Mitrovic',
      LastNameRequired: true,
      DateOfBirthEnabled: true,
      DateOfBirth: '2026-12-04T17:33:00+06:00',
      DateOfBirthRequired: false,
      StreetAddressEnabled: true,
      StreetAddressRequired: true,
      StreetAddress: 'Marsala Birjuzova',
      ZipPostalCodeEnabled: true,
      ZipPostalCodeRequired: true,
      ZipPostalCode: '23312',
      AreaEnabled: true,
      AreaRequired: true,
      Area: 'Banatsko Novo selo',
      DistrictEnabled: false,
      DistrictRequired: false,
      DistrictId: 0,
      AvailableDistrict: [
        {
          Disabled: false,
          Group: null,
          Selected: false,
          Text: 'Dhaka',
          Value: '0',
        },
      ],
      CityEnabled: false,
      CityRequired: false,
      CityId: 0,
      AvailableCitys: [
        {
          Disabled: false,
          Group: null,
          Selected: false,
          Text: 'Mirpur',
          Value: '0',
        },
      ],
      PhoneEnabled: true,
      PhoneRequired: true,
      Phone: '+38169797115',
      NewsletterEnabled: true,
      Newsletter: true,
    },
    Token:
      'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJDdXN0b21lcklkIjo2MDM5NzU0LCJleHAiOjE4MTE5MzQ0NzIuMH0.OeIxj7icfL6fZcgU7F_t40oJLrquBdeSvkjZPF9VuHM',
  });
