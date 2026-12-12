import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the apps branch on (`ErrorCode` in the error envelope). */
export const StorefrontErrorCode = {
  ProductNotFound: 'PRODUCT_NOT_FOUND',
  VariantNotFound: 'VARIANT_NOT_FOUND',
  CategoryNotFound: 'CATEGORY_NOT_FOUND',
  WidgetZoneNotFound: 'WIDGET_ZONE_NOT_FOUND',
  InvalidFilter: 'INVALID_FILTER',
} as const;
export type StorefrontErrorCode =
  (typeof StorefrontErrorCode)[keyof typeof StorefrontErrorCode];

const ERRORS: Record<StorefrontErrorCode, [HttpStatus, string]> = {
  PRODUCT_NOT_FOUND: [HttpStatus.NOT_FOUND, 'Product not found'],
  VARIANT_NOT_FOUND: [HttpStatus.NOT_FOUND, 'Variant not found'],
  CATEGORY_NOT_FOUND: [HttpStatus.NOT_FOUND, 'Category not found'],
  WIDGET_ZONE_NOT_FOUND: [HttpStatus.NOT_FOUND, 'Widget zone not found'],
  INVALID_FILTER: [HttpStatus.BAD_REQUEST, 'Validation failed'],
};

export class StorefrontException extends HttpException {
  constructor(code: StorefrontErrorCode, detail?: string) {
    const [status, message] = ERRORS[code];
    super({ message, errors: [detail ?? message], code }, status);
  }
}
