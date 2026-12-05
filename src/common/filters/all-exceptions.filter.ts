import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { AppConfig } from '../../config/configuration.js';
import {
  DEFAULT_ERROR_MESSAGE,
  INTERNAL_ERROR_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
} from '../../shared/constants/app.constants.js';
import { RetryLaterException } from '../exceptions/retry-later.exception.js';
import type { ApiErrorResponse } from '../interfaces/api-response.interface.js';

export interface ErrorDetails {
  statusCode: number;
  message: string;
  errors?: string[];
  /**
   * What the client needs to recover, from the exception's `data`; only the
   * mobile envelope shows it (as `Data`).
   */
  data?: object;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/**
 * Formats every uncaught error as the standard error envelope.
 * - HttpExceptions keep their status code and message; a
 *   `RetryLaterException` also sends `Retry-After`.
 * - Errors raised by Express middleware (e.g. malformed JSON bodies) keep
 *   their 4xx status when they are marked safe to expose.
 * - Anything else becomes a 500; its details are logged and only returned
 *   outside production.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);
  private readonly isProduction: boolean;

  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    config: ConfigService<AppConfig, true>,
  ) {
    this.isProduction = config.get('app.isProduction', { infer: true });
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request: unknown = ctx.getRequest();
    const path = String(httpAdapter.getRequestUrl(request)).split('?')[0];

    const details = this.resolve(exception);

    if (details.statusCode >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${String(httpAdapter.getRequestMethod(request))} ${path} -> ${details.statusCode}: ${this.describe(exception)}`,
        stack,
      );
    }

    const response: unknown = ctx.getResponse();
    if (exception instanceof RetryLaterException) {
      httpAdapter.setHeader(
        response,
        'Retry-After',
        String(exception.retryAfterSeconds),
      );
    }
    httpAdapter.reply(
      response,
      this.buildBody(details, path),
      details.statusCode,
    );
  }

  /** The response body for an error. Subclasses change the envelope. */
  protected buildBody(details: ErrorDetails, path: string): object {
    const body: ApiErrorResponse = {
      success: false,
      message: details.message,
      statusCode: details.statusCode,
      timestamp: new Date().toISOString(),
      path,
      ...(details.errors?.length ? { errors: details.errors } : {}),
    };
    return body;
  }

  private resolve(exception: unknown): ErrorDetails {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    const exposedStatus = this.getExposedClientErrorStatus(exception);
    if (exposedStatus !== undefined && exception instanceof Error) {
      return { statusCode: exposedStatus, message: exception.message };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message:
        !this.isProduction && exception instanceof Error
          ? exception.message
          : INTERNAL_ERROR_MESSAGE,
    };
  }

  private fromHttpException(exception: HttpException): ErrorDetails {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return { statusCode, message: response };
    }

    if (isRecord(response)) {
      const { message, errors, data } = response;

      // ValidationPipe reports one message per failed constraint.
      if (isStringArray(message)) {
        return {
          statusCode,
          message: VALIDATION_ERROR_MESSAGE,
          errors: message,
        };
      }

      return {
        statusCode,
        message:
          typeof message === 'string'
            ? message
            : exception.message || DEFAULT_ERROR_MESSAGE,
        errors: isStringArray(errors) ? errors : undefined,
        ...(isRecord(data) ? { data } : {}),
      };
    }

    return { statusCode, message: exception.message || DEFAULT_ERROR_MESSAGE };
  }

  /** Status of `http-errors` style errors (used by body-parser) flagged `expose`. */
  private getExposedClientErrorStatus(exception: unknown): number | undefined {
    if (!isRecord(exception) || exception.expose !== true) return undefined;
    const status = exception.status ?? exception.statusCode;
    return typeof status === 'number' && status >= 400 && status < 500
      ? status
      : undefined;
  }

  private describe(exception: unknown): string {
    if (exception instanceof Error) return exception.message;
    return typeof exception === 'string' ? exception : 'Unknown error';
  }
}
