import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes callers branch on (`code` in the error envelope). */
export const InventoryErrorCode = {
  Invalid: 'STOCK_INVALID',
  InsufficientStock: 'INSUFFICIENT_STOCK',
  RequestConflict: 'REQUEST_ID_CONFLICT',
  VariantNotAvailable: 'VARIANT_NOT_AVAILABLE',
  ReservationNotFound: 'RESERVATION_NOT_FOUND',
  ReservationConflict: 'RESERVATION_CONFLICT',
  ReservationClosed: 'RESERVATION_CLOSED',
} as const;

export type InventoryErrorCode =
  (typeof InventoryErrorCode)[keyof typeof InventoryErrorCode];

const Code = InventoryErrorCode;

const ERRORS: Record<InventoryErrorCode, [HttpStatus, string]> = {
  [Code.Invalid]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.InsufficientStock]: [HttpStatus.CONFLICT, 'Not enough stock'],
  [Code.RequestConflict]: [
    HttpStatus.CONFLICT,
    'The requestId was used for a different adjustment',
  ],
  [Code.VariantNotAvailable]: [HttpStatus.CONFLICT, 'Not on sale'],
  [Code.ReservationNotFound]: [HttpStatus.NOT_FOUND, 'Reservation not found'],
  [Code.ReservationConflict]: [
    HttpStatus.CONFLICT,
    'The reference was used for other items',
  ],
  [Code.ReservationClosed]: [
    HttpStatus.CONFLICT,
    'The reservation is no longer open',
  ],
};

export class InventoryException extends HttpException {
  constructor(
    readonly code: InventoryErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}
