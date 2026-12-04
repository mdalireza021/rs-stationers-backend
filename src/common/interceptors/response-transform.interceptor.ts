import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, type Observable } from 'rxjs';
import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  RESPONSE_MESSAGE_KEY,
  SKIP_RESPONSE_WRAP_KEY,
} from '../decorators/response.decorators.js';
import type { ApiSuccessResponse } from '../interfaces/api-response.interface.js';

/**
 * Wraps HTTP handler results in the standard success envelope. The HTTP status
 * code is left untouched; errors are formatted by AllExceptionsFilter.
 */
@Injectable()
export class ResponseTransformInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T> | T
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T> | T> {
    const targets = [context.getHandler(), context.getClass()];
    const skipWrap = this.reflector.getAllAndOverride<boolean | undefined>(
      SKIP_RESPONSE_WRAP_KEY,
      targets,
    );

    if (context.getType() !== 'http' || skipWrap) {
      return next.handle();
    }

    const message =
      this.reflector.getAllAndOverride<string | undefined>(
        RESPONSE_MESSAGE_KEY,
        targets,
      ) ?? DEFAULT_SUCCESS_MESSAGE;

    return next.handle().pipe(
      map((data) =>
        data instanceof StreamableFile
          ? data
          : {
              success: true as const,
              message,
              data: data ?? (null as T),
              timestamp: new Date().toISOString(),
            },
      ),
    );
  }
}
