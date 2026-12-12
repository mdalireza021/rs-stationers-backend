import {
  ACTIVE_JOB_STATUSES,
  type SystemJobStatus,
} from '../../database/schema/system-jobs.js';

/**
 * Where a job may go from each status. Only forward: a late or replayed
 * report from a worker can never reopen a finished job.
 */
const NEXT: Record<SystemJobStatus, readonly SystemJobStatus[]> = {
  PENDING: ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'],
  QUEUED: ['RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'],
  RUNNING: ['COMPLETED', 'FAILED', 'CANCELLED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
};

export const canTransition = (
  from: SystemJobStatus,
  to: SystemJobStatus,
): boolean => from === to || NEXT[from].includes(to);

export const isActive = (status: SystemJobStatus): boolean =>
  ACTIVE_JOB_STATUSES.includes(status);

export const isFinished = (status: SystemJobStatus): boolean =>
  !isActive(status);
