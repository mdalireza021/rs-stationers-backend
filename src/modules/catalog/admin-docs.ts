import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiParam,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../common/pipes/parse-positive-int.pipe.js';

/** Swagger pieces shared by the catalog admin routes. */

export const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageCatalog` permission.';

export const ApiIdParam = (name: string, example: number) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example,
  });

export const ApiNotFound = (what: string) =>
  ApiNotFoundResponse({
    description: `There is no such ${what}, or it was deleted.`,
    type: ApiErrorResponseDto,
  });

/**
 * A write's 400 (validation, or the item's own rules) and 409 (seName, or
 * `conflict`, another reason).
 */
export const ApiWriteErrors = (what: string, conflict?: string) =>
  applyDecorators(
    ApiBadRequestResponse({
      description: `The headers or the body are invalid, or the ${what} breaks a rule. \`errors\` lists every problem.`,
      type: ApiErrorResponseDto,
    }),
    ApiConflictResponse({
      description: conflict
        ? `Another product, category or brand uses the seName sent, ${conflict}.`
        : 'Another product, category or brand uses the seName sent.',
      type: ApiErrorResponseDto,
    }),
  );
