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
import {
  AUDIT_READ_KEY,
  SKIP_ACTIVITY_LOG_KEY,
} from './activity-log.decorators.js';
import { ActivityLogService } from './activity-log.service.js';

/** Requests that change something; reads are logged only with `@AuditRead()`. */
const LOGGED_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

const MAX_QUERY_KEYS = 20;
const MAX_QUERY_VALUE_LENGTH = 200;
/** Query keys an entry keeps: plain names, never `$where` or `a.b`. */
const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;

/**
 * The query string an entry keeps: at most 20 plain keys with text values,
 * each cut to 200 characters; undefined when there is none.
 */
export function loggedQuery(
  query: unknown,
): Record<string, string> | undefined {
  if (!query || typeof query !== 'object') return undefined;
  const kept: [string, string][] = [];
  for (const [key, value] of Object.entries(query)) {
    if (kept.length === MAX_QUERY_KEYS) break;
    if (!PLAIN_KEY.test(key)) continue;
    const text =
      typeof value === 'string'
        ? value
        : Array.isArray(value)
          ? value.filter((item) => typeof item === 'string').join(',')
          : null;
    if (text !== null) kept.push([key, text.slice(0, MAX_QUERY_VALUE_LENGTH)]);
  }
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

/**
 * Logs every successful change made through a route that requires an admin
 * permission (`@RequirePermission()`), and every read marked `@AuditRead()`:
 * who, which route with which parameters and query, and the route's
 * summary. `@SkipActivityLog()` leaves a route out. The entry is saved
 * before the response goes out, since a serverless function may stop right
 * after. A failed write is logged and does not fail the request, which
 * already happened.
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
    const handler = context.getHandler();
    if (this.reflector.get<boolean>(SKIP_ACTIVITY_LOG_KEY, handler)) {
      return next.handle();
    }
    const logged =
      LOGGED_METHODS.has(request.method) ||
      (request.method === 'GET' &&
        this.reflector.get<boolean>(AUDIT_READ_KEY, handler) === true);
    if (!logged) return next.handle();

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION_KEY,
      [handler, context.getClass()],
    );
    const customer = request.user;
    if (!permission || !customer?.customerId) return next.handle();

    const operation = this.reflector.get<{ summary?: string } | undefined>(
      DECORATORS.API_OPERATION,
      handler,
    );
    const route = (request.route as { path?: string } | undefined)?.path;
    const query = loggedQuery(request.query);
    const entry = {
      customerId: customer.customerId,
      permission,
      summary: operation?.summary ?? null,
      method: request.method,
      route: route ?? request.path,
      params: { ...(request.params as Record<string, string>) },
      ...(query ? { query } : {}),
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
