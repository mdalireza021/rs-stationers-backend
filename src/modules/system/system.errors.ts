import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes the admin app branches on (`code` in the error envelope). */
export const SystemErrorCode = {
  Disabled: 'SYSTEM_MANAGEMENT_DISABLED',
  NotConfigured: 'SYSTEM_INTEGRATION_NOT_CONFIGURED',
  NotFound: 'SYSTEM_NOT_FOUND',
  Invalid: 'SYSTEM_INVALID',
  ConfirmationMismatch: 'SYSTEM_CONFIRMATION_MISMATCH',
  ReauthFailed: 'SYSTEM_REAUTH_FAILED',
  RestoreInProgress: 'SYSTEM_RESTORE_IN_PROGRESS',
  JobInProgress: 'SYSTEM_JOB_IN_PROGRESS',
  IdempotencyConflict: 'SYSTEM_IDEMPOTENCY_CONFLICT',
  ProtectedBranch: 'SYSTEM_PROTECTED_BRANCH',
  BackupNotReady: 'SYSTEM_BACKUP_NOT_READY',
  BackupInvalid: 'SYSTEM_BACKUP_INVALID',
  PlanLimit: 'SYSTEM_PLAN_LIMIT',
  Upstream: 'SYSTEM_UPSTREAM_FAILED',
  Cooldown: 'SYSTEM_REDEPLOY_COOLDOWN',
  InvalidToken: 'SYSTEM_WORKER_TOKEN_INVALID',
} as const;

export type SystemErrorCode =
  (typeof SystemErrorCode)[keyof typeof SystemErrorCode];

const Code = SystemErrorCode;

const ERRORS: Record<SystemErrorCode, [HttpStatus, string]> = {
  [Code.Disabled]: [
    HttpStatus.SERVICE_UNAVAILABLE,
    'System management is switched off on this server',
  ],
  [Code.NotConfigured]: [
    HttpStatus.SERVICE_UNAVAILABLE,
    'This integration is not set up on this server',
  ],
  [Code.NotFound]: [HttpStatus.NOT_FOUND, 'Not found'],
  [Code.Invalid]: [HttpStatus.BAD_REQUEST, 'Validation failed'],
  [Code.ConfirmationMismatch]: [
    HttpStatus.BAD_REQUEST,
    'The typed confirmation does not match',
  ],
  [Code.ReauthFailed]: [
    HttpStatus.FORBIDDEN,
    'Your password could not be confirmed',
  ],
  [Code.RestoreInProgress]: [
    HttpStatus.CONFLICT,
    'A restore is already running',
  ],
  [Code.JobInProgress]: [
    HttpStatus.CONFLICT,
    'The same kind of job is already running',
  ],
  [Code.IdempotencyConflict]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This Idempotency-Key was already used with a different request',
  ],
  [Code.ProtectedBranch]: [
    HttpStatus.FORBIDDEN,
    'This branch is protected and cannot be changed here',
  ],
  [Code.BackupNotReady]: [
    HttpStatus.CONFLICT,
    'The backup is not available yet',
  ],
  [Code.BackupInvalid]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'The backup file failed verification',
  ],
  [Code.PlanLimit]: [HttpStatus.CONFLICT, 'The Neon plan does not allow this'],
  [Code.Upstream]: [
    HttpStatus.BAD_GATEWAY,
    'An external service refused the request',
  ],
  [Code.Cooldown]: [
    HttpStatus.TOO_MANY_REQUESTS,
    'A redeploy was requested a moment ago',
  ],
  [Code.InvalidToken]: [HttpStatus.UNAUTHORIZED, 'Not allowed'],
};

export class SystemException extends HttpException {
  constructor(
    readonly code: SystemErrorCode,
    ...details: string[]
  ) {
    const [status, message] = ERRORS[code];
    super(
      { message, errors: details.length ? details : [message], code },
      status,
    );
  }
}
