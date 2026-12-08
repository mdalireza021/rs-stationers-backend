import { applyDecorators, SetMetadata } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { PermissionPolicy } from './permission.policy.js';
import type { Permission } from './permissions.js';

/** Metadata with the permission a route requires (`Permission`). */
export const REQUIRED_PERMISSION_KEY = 'requiredPermission';

/**
 * Restricts a route or controller to customers whose roles grant
 * `permission`: no Token is a 401, a Token without the permission a 403. Also
 * documents the headers and both errors in Swagger. Successful changes
 * through such routes go into the activity log.
 */
export function RequirePermission(permission: Permission) {
  return applyDecorators(
    Can(PermissionPolicy, 'granted', () => [permission] as const),
    // Lets the activity log tell admin routes apart.
    SetMetadata(REQUIRED_PERMISSION_KEY, permission),
    ApiClientHeaders('required'),
    ApiForbiddenResponse({
      description: `The customer's roles do not grant the \`${permission}\` permission.`,
      type: ApiErrorResponseDto,
    }),
  );
}
