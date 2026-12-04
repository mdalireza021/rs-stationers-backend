import type { CustomerLoginFormDto } from './dto/customer-login-form.dto.js';
import type { CustomerLoginDataDto } from './dto/customer-login-response.dto.js';

/**
 * Login form defaults returned by `GET /customer/login`. Treat as read-only:
 * `CustomerService` hands out copies.
 */
export const DEFAULT_CUSTOMER_LOGIN_FORM: Readonly<CustomerLoginFormDto> =
  Object.freeze({
    Phone: null,
    Otp: null,
    ChoosenEmail: null,
    Email: null,
    PhoneEnabled: false,
    Password: null,
    RememberMe: false,
  });

/**
 * MOCK login result for client development, returned by `POST
 * /customer/login` until customers are authenticated against MongoDB. The
 * token is a fixed placeholder: it is not signed with this API's JWT_SECRET,
 * so this API itself rejects it. Treat as read-only.
 */
export const MOCK_CUSTOMER_LOGIN_DATA: Readonly<CustomerLoginDataDto> =
  Object.freeze({
    CustomerInfo: {
      Email: '',
      GenderEnabled: true,
      Gender: '',
      FirstNameEnabled: true,
      FirstName: '',
      FirstNameRequired: true,
      LastNameEnabled: true,
      LastName: '',
      LastNameRequired: true,
      DateOfBirthEnabled: true,
      DateOfBirth: '2026-12-04T17:33:00+06:00',
      DateOfBirthRequired: false,
      StreetAddressEnabled: true,
      StreetAddressRequired: true,
      StreetAddress: '',
      ZipPostalCodeEnabled: true,
      ZipPostalCodeRequired: true,
      ZipPostalCode: '',
      AreaEnabled: true,
      AreaRequired: true,
      Area: '',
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
      Phone: '',
      NewsletterEnabled: true,
      Newsletter: true,
    },
    Token:
      'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJDdXN0b21lcklkIjo2MDM5NzU0LCJleHAiOjE4MTE5MzQ0NzIuMH0.OeIxj7icfL6fZcgU7F_t40oJLrquBdeSvkjZPF9VuHM',
  });
