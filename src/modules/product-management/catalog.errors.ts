import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const CatalogErrorCode = {
  ProductNotFound: 'PRODUCT_NOT_FOUND',
  BrandNotFound: 'BRAND_NOT_FOUND',
  CategoryNotFound: 'CATEGORY_NOT_FOUND',
  ImageNotFound: 'PRODUCT_IMAGE_NOT_FOUND',
  Invalid: 'CATALOG_INVALID',
  SlugInUse: 'SLUG_IN_USE',
  BrandInUse: 'BRAND_IN_USE',
  CategoryInUse: 'CATEGORY_IN_USE',
  CategoryLoop: 'CATEGORY_LOOP',
  NotPublishable: 'PRODUCT_NOT_PUBLISHABLE',
  HasVariants: 'PRODUCT_HAS_VARIANTS',
  AxesNeedCategory: 'PRODUCT_AXES_NEED_CATEGORY',
  StockReserved: 'PRODUCT_HAS_RESERVATIONS',
} as const;

export type CatalogErrorCode =
  (typeof CatalogErrorCode)[keyof typeof CatalogErrorCode];

const Code = CatalogErrorCode;
const NOT_FOUND = HttpStatus.NOT_FOUND;
const CONFLICT = HttpStatus.CONFLICT;

const ERRORS: Record<CatalogErrorCode, [HttpStatus, string]> = {
  [Code.ProductNotFound]: [NOT_FOUND, 'Product not found'],
  [Code.BrandNotFound]: [NOT_FOUND, 'Brand not found'],
  [Code.CategoryNotFound]: [NOT_FOUND, 'Category not found'],
  [Code.ImageNotFound]: [NOT_FOUND, 'Image not found'],
  [Code.Invalid]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.SlugInUse]: [CONFLICT, 'The slug is already in use'],
  [Code.BrandInUse]: [CONFLICT, 'Products use this brand'],
  [Code.CategoryInUse]: [CONFLICT, 'The category is in use'],
  [Code.CategoryLoop]: [CONFLICT, 'A category cannot sit below itself'],
  [Code.NotPublishable]: [CONFLICT, 'The product cannot be published'],
  [Code.HasVariants]: [
    CONFLICT,
    'The product type cannot change while there are variants',
  ],
  [Code.AxesNeedCategory]: [CONFLICT, 'The variant axes need their categories'],
  [Code.StockReserved]: [CONFLICT, 'The product has reserved stock'],
};

export class CatalogException extends HttpException {
  constructor(
    readonly code: CatalogErrorCode,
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
const BY_CONSTRAINT: Record<string, CatalogErrorCode> = {
  products_slug_uq: Code.SlugInUse,
  brands_slug_uq: Code.SlugInUse,
  categories_slug_uq: Code.SlugInUse,
  categories_loop_check: Code.CategoryLoop,
  categories_parent_check: Code.CategoryLoop,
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

export async function translatingCatalogConstraints<T>(
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const code = BY_CONSTRAINT[constraintOf(error) ?? ''];
    if (code) throw new CatalogException(code);
    throw error;
  }
}
