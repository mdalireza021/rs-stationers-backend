import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';

/** Largest id accepted: the largest 32-bit signed integer. */
export const MAX_ID = 2_147_483_647;

/**
 * Accepts a route parameter only as a whole number from 1 to MAX_ID; 0,
 * negatives, fractions, text and huge numbers are a 400. The global
 * ValidationPipe (`transform: true`) may already have turned the text into a
 * number, so both are accepted.
 */
@Injectable()
export class ParsePositiveIntPipe implements PipeTransform<
  string | number,
  number
> {
  transform(value: string | number, metadata: ArgumentMetadata): number {
    const id =
      typeof value === 'number'
        ? value
        : value.trim() === ''
          ? NaN
          : Number(value);
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: [
          `${metadata.data ?? 'id'} must be a whole number from 1 to ${MAX_ID}`,
        ],
      });
    }
    return id;
  }
}
