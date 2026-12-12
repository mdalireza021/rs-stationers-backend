import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const WidgetZoneErrorCode = {
  NotFound: 'WIDGET_ZONE_NOT_FOUND',
  NameInUse: 'WIDGET_ZONE_NAME_IN_USE',
  SystemNameInUse: 'WIDGET_ZONE_KEY_IN_USE',
  Invalid: 'WIDGET_ZONE_INVALID',
  ProductNotFound: 'WIDGET_ZONE_PRODUCT_NOT_FOUND',
  ProductAlreadyAssigned: 'WIDGET_ZONE_PRODUCT_ALREADY_ASSIGNED',
  ProductNotAssigned: 'WIDGET_ZONE_PRODUCT_NOT_ASSIGNED',
  OrderMismatch: 'WIDGET_ZONE_ORDER_MISMATCH',
  Full: 'WIDGET_ZONE_FULL',
  TooManyZones: 'WIDGET_ZONE_LIMIT',
} as const;

export type WidgetZoneErrorCode =
  (typeof WidgetZoneErrorCode)[keyof typeof WidgetZoneErrorCode];

const Code = WidgetZoneErrorCode;

const ERRORS: Record<WidgetZoneErrorCode, [HttpStatus, string]> = {
  [Code.NotFound]: [HttpStatus.NOT_FOUND, 'Widget zone not found'],
  [Code.NameInUse]: [
    HttpStatus.CONFLICT,
    'Another widget zone already has this name',
  ],
  [Code.SystemNameInUse]: [
    HttpStatus.CONFLICT,
    'Another widget zone already has this system name',
  ],
  [Code.Invalid]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.ProductNotFound]: [HttpStatus.NOT_FOUND, 'Product not found'],
  [Code.ProductAlreadyAssigned]: [
    HttpStatus.CONFLICT,
    'The product is already in this widget zone',
  ],
  [Code.ProductNotAssigned]: [
    HttpStatus.NOT_FOUND,
    'The product is not in this widget zone',
  ],
  [Code.OrderMismatch]: [
    HttpStatus.BAD_REQUEST,
    "The order must list exactly the zone's products",
  ],
  [Code.Full]: [HttpStatus.CONFLICT, 'The widget zone is full'],
  [Code.TooManyZones]: [
    HttpStatus.CONFLICT,
    'The store has the most widget zones it may have',
  ],
};

export class WidgetZoneException extends HttpException {
  constructor(
    readonly code: WidgetZoneErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}
