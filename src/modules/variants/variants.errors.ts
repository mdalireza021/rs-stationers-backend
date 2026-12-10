import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const VariantErrorCode = {
  ProductNotFound: 'PRODUCT_NOT_FOUND',
  VariantNotFound: 'VARIANT_NOT_FOUND',
  ImageNotFound: 'VARIANT_IMAGE_NOT_FOUND',
  InvalidAxes: 'VARIANT_AXES_INVALID',
  InvalidVariant: 'VARIANT_INVALID',
  AxesInUse: 'VARIANT_AXES_IN_USE',
  SimpleHasVariant: 'SIMPLE_PRODUCT_HAS_VARIANT',
  CombinationExists: 'VARIANT_COMBINATION_EXISTS',
  SkuInUse: 'VARIANT_SKU_IN_USE',
  BarcodeInUse: 'VARIANT_BARCODE_IN_USE',
  LastActiveVariant: 'LAST_ACTIVE_VARIANT',
  NotSellable: 'VARIANT_NOT_SELLABLE',
  Reserved: 'VARIANT_HAS_RESERVATIONS',
} as const;

export type VariantErrorCode =
  (typeof VariantErrorCode)[keyof typeof VariantErrorCode];

const Code = VariantErrorCode;

const ERRORS: Record<VariantErrorCode, [HttpStatus, string]> = {
  [Code.ProductNotFound]: [HttpStatus.NOT_FOUND, 'Product not found'],
  [Code.VariantNotFound]: [HttpStatus.NOT_FOUND, 'Variant not found'],
  [Code.ImageNotFound]: [HttpStatus.NOT_FOUND, 'Image not found'],
  [Code.InvalidAxes]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.InvalidVariant]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.AxesInUse]: [HttpStatus.CONFLICT, 'Variants depend on these axes'],
  [Code.SimpleHasVariant]: [
    HttpStatus.CONFLICT,
    'A simple product has one variant',
  ],
  [Code.CombinationExists]: [
    HttpStatus.CONFLICT,
    'The combination already exists',
  ],
  [Code.SkuInUse]: [HttpStatus.CONFLICT, 'SKU is already in use'],
  [Code.BarcodeInUse]: [HttpStatus.CONFLICT, 'Barcode is already in use'],
  [Code.LastActiveVariant]: [
    HttpStatus.CONFLICT,
    'An active product needs an active variant',
  ],
  [Code.NotSellable]: [
    HttpStatus.CONFLICT,
    'An active variant of an active product needs a price',
  ],
  [Code.Reserved]: [HttpStatus.CONFLICT, 'The variant has reserved stock'],
};

/** A variant failure with its code, status and details. */
export class VariantException extends HttpException {
  constructor(
    readonly code: VariantErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}

/** The database's last word, for what two requests can race past the checks. */
const BY_CONSTRAINT: Record<string, VariantErrorCode> = {
  product_variants_sku_uq: Code.SkuInUse,
  product_variants_barcode_uq: Code.BarcodeInUse,
  product_variants_combination_uq: Code.CombinationExists,
  products_published_variant_check: Code.LastActiveVariant,
  product_variants_complete_check: Code.NotSellable,
  products_simple_variant_check: Code.SimpleHasVariant,
  product_variants_reserved_check: Code.Reserved,
};

const constraintOf = (error: unknown): string | undefined => {
  for (
    let e = error, depth = 0;
    e && typeof e === 'object' && depth < 3;
    depth++
  ) {
    const { constraint, cause } = e as {
      constraint?: unknown;
      cause?: unknown;
    };
    if (typeof constraint === 'string') return constraint;
    e = cause;
  }
  return undefined;
};

/** Runs `work`, turning a refusal by the database into the matching error. */
export async function translatingConstraints<T>(
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const code = BY_CONSTRAINT[constraintOf(error) ?? ''];
    if (code) throw new VariantException(code);
    throw error;
  }
}
