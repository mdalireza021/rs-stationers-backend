import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes clients branch on: `ErrorCode` (storefront) or `code` (admin). */
export const ShippingErrorCode = {
  AddressNotFound: 'ADDRESS_NOT_FOUND',
  AddressAccessDenied: 'ADDRESS_ACCESS_DENIED',
  InvalidDistrictArea: 'INVALID_DISTRICT_AREA',
  DistrictInactive: 'DISTRICT_INACTIVE',
  AreaInactive: 'AREA_INACTIVE',
  NotConfigured: 'SHIPPING_NOT_CONFIGURED',
  MethodInactive: 'SHIPPING_METHOD_INACTIVE',
  QuoteRequired: 'SHIPPING_QUOTE_REQUIRED',
  QuoteInvalid: 'SHIPPING_QUOTE_INVALID',
  QuoteExpired: 'SHIPPING_QUOTE_EXPIRED',
  PriceChanged: 'SHIPPING_PRICE_CHANGED',
  MethodChanged: 'SHIPPING_METHOD_CHANGED',
  // Admin only.
  MethodInUse: 'SHIPPING_METHOD_IN_USE',
  MethodArchived: 'SHIPPING_METHOD_ARCHIVED',
  MethodNameInUse: 'SHIPPING_METHOD_NAME_IN_USE',
} as const;

export type ShippingErrorCode =
  (typeof ShippingErrorCode)[keyof typeof ShippingErrorCode];

const Code = ShippingErrorCode;

const ERRORS: Record<ShippingErrorCode, [HttpStatus, string]> = {
  [Code.AddressNotFound]: [HttpStatus.NOT_FOUND, 'Address not found'],
  [Code.AddressAccessDenied]: [
    HttpStatus.FORBIDDEN,
    'Sign in to use a saved address',
  ],
  [Code.InvalidDistrictArea]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'The district and area do not match',
  ],
  [Code.DistrictInactive]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'We do not deliver to this district at the moment',
  ],
  [Code.AreaInactive]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'We do not deliver to this area at the moment',
  ],
  [Code.NotConfigured]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Delivery is not available for this district',
  ],
  [Code.MethodInactive]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Delivery to this district is paused',
  ],
  [Code.QuoteRequired]: [
    HttpStatus.BAD_REQUEST,
    'A shipping quote is required',
  ],
  [Code.QuoteInvalid]: [
    HttpStatus.BAD_REQUEST,
    'The shipping quote is not valid',
  ],
  [Code.QuoteExpired]: [HttpStatus.CONFLICT, 'The shipping quote has expired'],
  [Code.PriceChanged]: [HttpStatus.CONFLICT, 'The shipping charge has changed'],
  [Code.MethodChanged]: [
    HttpStatus.CONFLICT,
    'The shipping method has changed',
  ],
  [Code.MethodInUse]: [
    HttpStatus.CONFLICT,
    'The shipping method still has districts',
  ],
  [Code.MethodArchived]: [
    HttpStatus.CONFLICT,
    'The shipping method is archived',
  ],
  [Code.MethodNameInUse]: [HttpStatus.CONFLICT, 'Name is already in use'],
};

/** A shipping failure with its code, status and message. */
export class ShippingException extends HttpException {
  constructor(
    readonly code: ShippingErrorCode,
    detail: string,
    data?: object,
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: [detail], code, ...(data ? { data } : {}) },
      status,
    );
  }
}
