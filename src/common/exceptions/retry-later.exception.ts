import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * A 429 that says, in the `Retry-After` header, how many seconds to wait
 * before trying again. `AllExceptionsFilter` sets the header.
 */
export class RetryLaterException extends HttpException {
  readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number, errors?: string[]) {
    super(
      errors?.length ? { message, errors } : message,
      HttpStatus.TOO_MANY_REQUESTS,
    );
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}
