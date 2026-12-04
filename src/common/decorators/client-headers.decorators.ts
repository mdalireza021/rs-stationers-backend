import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiSecurity,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SECURITY_SCHEMES } from '../../shared/constants/app.constants.js';
import {
  ApiErrorResponseDto,
  MobileErrorResponseDto,
} from '../dto/api-response.dto.js';
import type {
  ClientInfo,
  RequestWithClientInfo,
} from '../interfaces/client-info.interface.js';

export const SKIP_DEVICE_ID_KEY = 'client-headers:skip-device-id';

/**
 * Lets a route or controller be called without the `deviceId` header. Meant
 * for infrastructure routes such as health checks, not for client features.
 */
export const SkipDeviceId = () => SetMetadata(SKIP_DEVICE_ID_KEY, true);

/** Injects the {@link ClientInfo} that `ClientHeadersGuard` read from the headers. */
export const Client = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ClientInfo | undefined =>
    context.switchToHttp().getRequest<RequestWithClientInfo>().clientInfo,
);

/**
 * Documents the client headers in Swagger: `deviceId` is always required;
 * `Token` is `optional` (guests allowed) or `required` (signed-in customers).
 * Pass `errorType` for routes whose errors use another envelope.
 */
export function ApiClientHeaders(
  token: 'optional' | 'required' = 'optional',
  errorType:
    | typeof ApiErrorResponseDto
    | typeof MobileErrorResponseDto = ApiErrorResponseDto,
) {
  const withToken = ApiSecurity({
    [SECURITY_SCHEMES.DEVICE_ID]: [],
    [SECURITY_SCHEMES.TOKEN]: [],
  });

  return applyDecorators(
    withToken,
    ...(token === 'optional' ? [ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)] : []),
    ApiBadRequestResponse({
      description: 'The `deviceId` header is missing or invalid.',
      type: errorType,
    }),
    ApiUnauthorizedResponse({
      description:
        token === 'optional'
          ? 'A `Token` header was sent but is invalid or expired.'
          : 'The `Token` header is missing, invalid or expired.',
      type: errorType,
    }),
  );
}
