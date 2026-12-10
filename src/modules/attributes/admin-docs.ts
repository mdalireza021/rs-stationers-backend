import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiParam,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../common/pipes/parse-positive-int.pipe.js';

export const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageCatalog` permission.';

export const idParam = (name: string) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1,
  });

export const badRequestDocs = ApiBadRequestResponse({
  description: 'Invalid headers or body. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

export const notFoundDocs = (description: string) =>
  ApiNotFoundResponse({ description, type: ApiErrorResponseDto });

export const conflictDocs = (description: string) =>
  ApiConflictResponse({ description, type: ApiErrorResponseDto });
