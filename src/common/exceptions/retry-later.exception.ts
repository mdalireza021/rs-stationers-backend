import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * A 429, or the `status` given (e.g. 503), that says, in the `Retry-After`
 * header, how many seconds to wait before trying again.
 * `AllExceptionsFilter` sets the header.
 */
export class RetryLaterException extends HttpException {
  readonly retryAfterSeconds: number;

  constructor(
    message: string,
    retryAfterSeconds: number,
    errors?: string[],
    status: HttpStatus = HttpStatus.TOO_MANY_REQUESTS,
  ) {
    super(errors?.length ? { message, errors } : message, status);
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}
