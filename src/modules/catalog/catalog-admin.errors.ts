import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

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

export const seNameInUse = (
  kind: 'category' | 'manufacturer' | 'product',
  seName: string,
): ConflictException =>
  new ConflictException({
    message: SENAME_IN_USE_MESSAGE,
    errors: [`Another ${kind} uses the seName ${seName}`],
  });
