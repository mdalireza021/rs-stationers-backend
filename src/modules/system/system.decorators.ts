import { applyDecorators, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { SystemEnabledGuard } from './system-enabled.guard.js';
import { IDEMPOTENCY_KEY_PATTERN } from './system.constants.js';
import { SystemErrorCode, SystemException } from './system.errors.js';

/** Guards a controller: switched off unless SYSTEM_MANAGEMENT_ENABLED, and documents the 503. */
export const SystemRoutes = () =>
  applyDecorators(
    UseGuards(SystemEnabledGuard),
    ApiServiceUnavailableResponse({
      description:
        '`SYSTEM_MANAGEMENT_DISABLED` (switched off on this server) or `SYSTEM_INTEGRATION_NOT_CONFIGURED` (a credential is missing; `errors` names the variables).',
      type: ApiErrorResponseDto,
    }),
  );

export const ApiIdempotencyKey = () =>
  ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      '16-64 characters (letters, digits, `-`, `_`). Repeat the request with the same key after a timeout and the first job is returned instead of a second one. The same key with a different body is a 422.',
  });

/** The `Idempotency-Key` header, or undefined; a malformed one is a 400. */
export function idempotencyKeyOf(
  value: string | undefined,
): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw new SystemException(
      SystemErrorCode.Invalid,
      'Idempotency-Key must be 16-64 characters: letters, digits, "-" and "_"',
    );
  }
  return value;
}

export const BAD_REQUEST_DOCS = ApiBadRequestResponse({
  description:
    'Invalid headers, parameters or body. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});
