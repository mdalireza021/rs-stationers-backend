import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const AttributeErrorCode = {
  AttributeNotFound: 'ATTRIBUTE_NOT_FOUND',
  OptionNotFound: 'ATTRIBUTE_OPTION_NOT_FOUND',
  CategoryNotFound: 'CATEGORY_NOT_FOUND',
  AssignmentNotFound: 'CATEGORY_ATTRIBUTE_NOT_FOUND',
  ProductNotFound: 'PRODUCT_NOT_FOUND',
  KeyInUse: 'ATTRIBUTE_KEY_IN_USE',
  OptionValueInUse: 'ATTRIBUTE_OPTION_VALUE_IN_USE',
  AttributeInUse: 'ATTRIBUTE_IN_USE',
  OptionInUse: 'ATTRIBUTE_OPTION_IN_USE',
  UnitLocked: 'ATTRIBUTE_UNIT_LOCKED',
  InvalidDefinition: 'ATTRIBUTE_INVALID',
  InvalidSpecifications: 'SPECIFICATIONS_INVALID',
} as const;

export type AttributeErrorCode =
  (typeof AttributeErrorCode)[keyof typeof AttributeErrorCode];

const Code = AttributeErrorCode;

const ERRORS: Record<AttributeErrorCode, [HttpStatus, string]> = {
  [Code.AttributeNotFound]: [HttpStatus.NOT_FOUND, 'Attribute not found'],
  [Code.OptionNotFound]: [HttpStatus.NOT_FOUND, 'Option not found'],
  [Code.CategoryNotFound]: [HttpStatus.NOT_FOUND, 'Category not found'],
  [Code.AssignmentNotFound]: [
    HttpStatus.NOT_FOUND,
    'The attribute is not assigned to this category',
  ],
  [Code.ProductNotFound]: [HttpStatus.NOT_FOUND, 'Product not found'],
  [Code.KeyInUse]: [HttpStatus.CONFLICT, 'Key is already in use'],
  [Code.OptionValueInUse]: [HttpStatus.CONFLICT, 'Option already exists'],
  [Code.AttributeInUse]: [HttpStatus.CONFLICT, 'The attribute is in use'],
  [Code.OptionInUse]: [HttpStatus.CONFLICT, 'The option is in use'],
  [Code.UnitLocked]: [HttpStatus.CONFLICT, 'The unit can no longer change'],
  [Code.InvalidDefinition]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.InvalidSpecifications]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
};

/** An attribute or specification failure with its code, status and details. */
export class AttributeException extends HttpException {
  constructor(
    readonly code: AttributeErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}
