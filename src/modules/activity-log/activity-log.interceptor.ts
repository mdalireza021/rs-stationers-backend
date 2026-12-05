import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DECORATORS } from '@nestjs/swagger';
import type { Request } from 'express';
import { concatMap, type Observable } from 'rxjs';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import type { Permission } from '../security/permissions.js';
import { REQUIRED_PERMISSION_KEY } from '../security/require-permission.decorator.js';
import { ActivityLogService } from './activity-log.service.js';

/** Requests that change something; reads are not logged. */
const LOGGED_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

/**
 * Logs every successful change made through a route that requires an admin
 * permission (`@RequirePermission()`): who, which route with which
 * parameters, and the route's summary. The entry is saved before the
 * response goes out, since a serverless function may stop right after. A
 * failed write is logged and does not fail the change, which already
 * happened.
 */
@Injectable()
export class ActivityLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ActivityLogInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly activityLog: ActivityLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedCustomer | null }>();
    if (!LOGGED_METHODS.has(request.method)) return next.handle();

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const customer = request.user;
    if (!permission || !customer?.customerId) return next.handle();

    const operation = this.reflector.get<{ summary?: string } | undefined>(
      DECORATORS.API_OPERATION,
      context.getHandler(),
    );
    const route = (request.route as { path?: string } | undefined)?.path;
    const entry = {
      customerId: customer.customerId,
      permission,
      summary: operation?.summary ?? null,
      method: request.method,
      route: route ?? request.path,
      params: { ...(request.params as Record<string, string>) },
      ipAddress: request.ip ?? null,
    };

    return next.handle().pipe(
      concatMap(async (result: unknown) => {
        try {
          await this.activityLog.record(entry);
        } catch (error) {
          this.logger.error('Could not save an activity log entry', {
            route: entry.route,
            customerId: entry.customerId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        return result;
      }),
    );
  }
}
