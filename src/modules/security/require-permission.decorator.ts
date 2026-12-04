import { applyDecorators } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { PermissionPolicy } from './permission.policy.js';
import type { Permission } from './permissions.js';

/**
 * Restricts a route or controller to customers whose roles grant
 * `permission`: no Token is a 401, a Token without the permission a 403. Also
 * documents the headers and both errors in Swagger.
 */
export function RequirePermission(permission: Permission) {
  return applyDecorators(
    Can(PermissionPolicy, 'granted', () => [permission] as const),
    ApiClientHeaders('required'),
    ApiForbiddenResponse({
      description: `The customer's roles do not grant the \`${permission}\` permission.`,
      type: ApiErrorResponseDto,
    }),
  );
}
