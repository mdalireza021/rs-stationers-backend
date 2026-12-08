import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { isMongoId } from 'class-validator';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';

/**
 * Accepts a route parameter only as a MongoDB id: 24 hexadecimal characters,
 * returned in lowercase. Anything else is a 400, before any query runs.
 */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string, metadata: ArgumentMetadata): string {
    if (typeof value !== 'string' || !isMongoId(value)) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: [`${metadata.data ?? 'id'} must be 24 hexadecimal characters`],
      });
    }
    return value.toLowerCase();
  }
}
