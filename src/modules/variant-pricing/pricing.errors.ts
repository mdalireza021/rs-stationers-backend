import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const PricingErrorCode = {
  Invalid: 'PRICE_INVALID',
  NotFound: 'PRICE_NOT_FOUND',
} as const;

export type PricingErrorCode =
  (typeof PricingErrorCode)[keyof typeof PricingErrorCode];

const ERRORS: Record<PricingErrorCode, [HttpStatus, string]> = {
  PRICE_INVALID: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  PRICE_NOT_FOUND: [HttpStatus.NOT_FOUND, 'The variant has no price'],
};

export class PricingException extends HttpException {
  constructor(
    readonly code: PricingErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}
