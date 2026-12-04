import type { CustomerInfoDto } from './dto/customer-info.dto.js';
import type { CustomerLoginFormDto } from './dto/customer-login-form.dto.js';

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

/** Store settings in `CustomerInfoDto`: which fields exist, and the lists. */
export type CustomerFormSettings = Pick<
  CustomerInfoDto,
  | 'GenderEnabled'
  | 'FirstNameEnabled'
  | 'FirstNameRequired'
  | 'LastNameEnabled'
  | 'LastNameRequired'
  | 'DateOfBirthEnabled'
  | 'DateOfBirthRequired'
  | 'StreetAddressEnabled'
  | 'StreetAddressRequired'
  | 'ZipPostalCodeEnabled'
  | 'ZipPostalCodeRequired'
  | 'AreaEnabled'
  | 'AreaRequired'
  | 'DistrictEnabled'
  | 'DistrictRequired'
  | 'AvailableDistrict'
  | 'CityEnabled'
  | 'CityRequired'
  | 'AvailableCitys'
  | 'PhoneEnabled'
  | 'PhoneRequired'
  | 'NewsletterEnabled'
>;

/**
 * Customer form settings shown with every customer profile. Hard-coded until
 * store settings are stored in MongoDB. Treat as read-only: copy the lists.
 */
export const CUSTOMER_FORM_SETTINGS: Readonly<CustomerFormSettings> =
  Object.freeze({
    GenderEnabled: true,
    FirstNameEnabled: true,
    FirstNameRequired: true,
    LastNameEnabled: true,
    LastNameRequired: true,
    DateOfBirthEnabled: true,
    DateOfBirthRequired: false,
    StreetAddressEnabled: true,
    StreetAddressRequired: true,
    ZipPostalCodeEnabled: true,
    ZipPostalCodeRequired: true,
    AreaEnabled: true,
    AreaRequired: true,
    DistrictEnabled: false,
    DistrictRequired: false,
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
    NewsletterEnabled: true,
  });

/** `Message` of a successful `POST /customer/info`. */
export const CUSTOMER_INFO_UPDATED_MESSAGE =
  'Customer Info updated successfully';
