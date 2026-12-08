import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { DuplicateSeNameError } from './catalog.errors.js';
import type { CatalogKind } from './se-name.js';
import { SeNameTakenError } from './se-name.service.js';

/** Errors of the catalog admin routes, in the standard error envelope. */

export const SENAME_IN_USE_MESSAGE = 'SeName is already in use';
export const SENAME_EMPTY_ERROR = 'seName must contain a letter or a digit';

export const notFound = (
  kind: 'category' | 'manufacturer' | 'product',
  id: number,
): NotFoundException =>
  new NotFoundException({
    message: `${kind[0].toUpperCase()}${kind.slice(1)} not found`,
    errors: [`There is no ${kind} with id ${id}`],
  });

export const invalid = (
  kind: 'category' | 'manufacturer' | 'product',
  errors: string[],
): BadRequestException =>
  new BadRequestException({ message: `The ${kind} is not valid`, errors });

/** `usedBy` is the kind of item that has the seName; by default, `kind`. */
export const seNameInUse = (
  kind: CatalogKind,
  seName: string,
  usedBy: CatalogKind = kind,
): ConflictException =>
  new ConflictException({
    message: SENAME_IN_USE_MESSAGE,
    errors: [
      `${usedBy === kind ? 'Another' : 'A'} ${usedBy} uses the seName ${seName}`,
    ],
  });

/** A seName conflict as the 409 for saving a `kind`, or the error as it is. */
export function seNameConflictOr(kind: CatalogKind, error: unknown): unknown {
  if (error instanceof SeNameTakenError) {
    return seNameInUse(kind, error.seName, error.usedBy);
  }
  if (error instanceof DuplicateSeNameError) {
    return seNameInUse(kind, error.seName);
  }
  return error;
}

export const PRODUCT_CHANGED_MESSAGE =
  'The product changed while it was being saved';

/** The product changed on every attempt to save an edit. */
export const productChanged = (productId: number): ConflictException =>
  new ConflictException({
    message: PRODUCT_CHANGED_MESSAGE,
    errors: [
      `Product ${productId} changed (e.g. an order took stock) while the edit was saved. Nothing was changed: send the edit again`,
    ],
  });
