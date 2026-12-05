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
  | 'CityEnabled'
  | 'CityRequired'
  | 'PhoneEnabled'
  | 'PhoneRequired'
  | 'NewsletterEnabled'
>;

/**
 * Customer form settings shown with every customer profile, and enforced by
 * `validateCustomerProfile`: a shown field marked required must be filled in.
 * The district and city lists come from the directory
 * (`DirectoryService.addressChoices`).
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
    StreetAddressRequired: false,
    ZipPostalCodeEnabled: true,
    ZipPostalCodeRequired: false,
    AreaEnabled: true,
    AreaRequired: false,
    DistrictEnabled: false,
    DistrictRequired: false,
    CityEnabled: false,
    CityRequired: false,
    PhoneEnabled: true,
    PhoneRequired: true,
    NewsletterEnabled: true,
  });

/** `Message` of a successful `POST /customer/info`. */
export const CUSTOMER_INFO_UPDATED_MESSAGE =
  'Customer Info updated successfully';

/** Most addresses a customer can keep in the address book. */
export const MAX_CUSTOMER_ADDRESSES = 10;

/** `Message` of a successful `POST /customer/changepassword`, as in nopCommerce. */
export const PASSWORD_CHANGED_MESSAGE = 'Password was changed';

/** Sign-in refused because an administrator deactivated the account. */
export const ACCOUNT_DEACTIVATED_MESSAGE = 'This account has been deactivated';
