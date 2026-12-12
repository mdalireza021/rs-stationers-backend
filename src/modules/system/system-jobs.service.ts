import { createHash } from 'node:crypto';
import { HttpException, Injectable } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import type {
  SystemJobStatus,
  SystemJobType,
} from '../../database/schema/system-jobs.js';
import { ManifestStore, type JobManifest } from './manifest-store.js';
import { SecretRedactor } from './secret-redactor.js';
import { JOB_DEADLINE_MS } from './system.constants.js';
import { SystemErrorCode, SystemException } from './system.errors.js';
import {
  IdempotentReplayError,
  RedeployLockedError,
  RestoreLockedError,
  SystemRepository,
  type JobPatch,
  type JobRow,
  type NewJob,
} from './system.repository.js';
import { isFinished } from './job-state.js';
import type { JobDto, JobPageDto } from './dto/system.dto.js';

export const toJobDto = (job: JobRow): JobDto => ({
  jobId: job.jobId,
  type: job.type,
  status: job.status,
  backupId: job.backupId,
  filename: job.filename,
  sizeBytes: job.sizeBytes,
  sha256: job.sha256,
  sourceBranchId: job.sourceBranchId,
  targetBranchId: job.targetBranchId,
  pgVersion: job.pgVersion,
  startedAt: job.startedAt?.toISOString() ?? null,
  completedAt: job.completedAt?.toISOString() ?? null,
  durationMs: job.durationMs,
  initiatedBy: job.initiatedBy,
  error: job.error,
  workflowRunId: job.workflowRunId,
  createdAt: job.createdAt.toISOString(),
  details: job.details,
});

const toManifest = (job: JobRow): JobManifest => ({
  kind: 'job',
  jobId: job.jobId,
  type: job.type,
  status: job.status,
  backupId: job.backupId,
  filename: job.filename,
  sizeBytes: job.sizeBytes,
  sha256: job.sha256,
  sourceBranchId: job.sourceBranchId,
  targetBranchId: job.targetBranchId,
  pgVersion: job.pgVersion,
  initiatedBy: job.initiatedBy,
  startedAt: job.startedAt?.toISOString() ?? null,
  completedAt: job.completedAt?.toISOString() ?? null,
  error: job.error,
  workflowRunId: job.workflowRunId,
  updatedAt: job.updatedAt.toISOString(),
});

/** A stable fingerprint of a request body, to tell a replay from a clash. */
export const requestHash = (value: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(value ?? null))
    .digest('hex');

/** Creating, advancing and reading jobs; every change is mirrored outside the database. */
@Injectable()
export class SystemJobsService {
  constructor(
    private readonly repository: SystemRepository,
    private readonly manifests: ManifestStore,
    private readonly redactor: SecretRedactor,
  ) {}

  /**
   * Starts a job. A repeated `idempotencyKey` of the same admin and request
   * returns the first job (`replayed`); with another request it is a 422.
   * @throws SystemException RestoreInProgress when a restore is unfinished.
   */
  async start(
    values: Omit<NewJob, 'status' | 'requestHash'> & {
      status?: SystemJobStatus;
    },
    options: { hashOf?: unknown } = {},
  ): Promise<{ job: JobRow; replayed: boolean }> {
    await this.expireOverdue();
    const hash = requestHash(options.hashOf ?? { type: values.type });
    if (values.idempotencyKey) {
      const existing = await this.repository.findJobByKey(
        values.initiatedBy,
        values.idempotencyKey,
      );
      if (existing)
        return { job: this.sameRequest(existing, hash), replayed: true };
    }
    try {
      const job = await this.repository.createJob({
        status: 'PENDING',
        deadlineAt: new Date(Date.now() + JOB_DEADLINE_MS),
        ...values,
        requestHash: hash,
      });
      await this.manifests.writeJob(toManifest(job));
      return { job, replayed: false };
    } catch (error) {
      if (error instanceof RestoreLockedError) {
        throw new SystemException(SystemErrorCode.RestoreInProgress);
      }
      if (error instanceof RedeployLockedError) {
        throw new SystemException(
          SystemErrorCode.JobInProgress,
          'A redeploy is already running',
        );
      }
      if (error instanceof IdempotentReplayError) {
        return { job: this.sameRequest(error.existing, hash), replayed: true };
      }
      throw error;
    }
  }

  private sameRequest(existing: JobRow, hash: string): JobRow {
    if (existing.requestHash !== hash) {
      throw new SystemException(SystemErrorCode.IdempotencyConflict);
    }
    return existing;
  }

  /** Moves a job forward; a refused move (late replay) returns the job as it is. */
  async advance(jobId: number, patch: JobPatch): Promise<JobRow> {
    const current = await this.require(jobId);
    const now = new Date();
    const finishing = patch.status && isFinished(patch.status);
    const next: JobPatch = {
      ...patch,
      ...(patch.error !== undefined && patch.error !== null
        ? { error: this.redactor.redact(patch.error) }
        : {}),
      ...(patch.status === 'RUNNING' && !current.startedAt
        ? { startedAt: now }
        : {}),
      ...(finishing
        ? {
            completedAt: now,
            durationMs:
              now.getTime() -
              (current.startedAt ?? current.createdAt).getTime(),
          }
        : {}),
      ...(patch.details
        ? { details: { ...current.details, ...patch.details } }
        : {}),
    };
    const updated = await this.repository.updateJob(
      jobId,
      next,
      current.status,
    );
    if (!updated) return current;
    await this.manifests.writeJob(toManifest(updated));
    return updated;
  }

  fail(jobId: number, error: unknown): Promise<JobRow> {
    return this.advance(jobId, {
      status: 'FAILED',
      error: this.redactor.describe(error),
    });
  }

  /**
   * Marks the job failed and returns the error to throw: an HTTP error as it
   * is, anything else as a redacted 502, so a raw message with a secret in
   * it never reaches the response.
   */
  async failed(jobId: number, error: unknown): Promise<Error> {
    await this.fail(jobId, error);
    if (error instanceof HttpException) return error;
    return new SystemException(
      SystemErrorCode.Upstream,
      this.redactor.describe(error),
    );
  }

  async require(jobId: number): Promise<JobRow> {
    const job = await this.get(jobId);
    if (!job) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        `There is no job ${jobId}`,
      );
    }
    return job;
  }

  async get(jobId: number): Promise<JobRow | null> {
    await this.expireOverdue();
    return this.repository.findJob(jobId);
  }

  async list(
    filter: { type?: SystemJobType; status?: SystemJobStatus },
    page: { pageNumber: number; pageSize: number },
  ): Promise<JobPageDto> {
    await this.expireOverdue();
    const result = await this.repository.listJobs(filter, page);
    return {
      ...page,
      totalCount: result.totalCount,
      totalPages: totalPages(result.totalCount, page.pageSize),
      items: result.items.map(toJobDto),
    };
  }

  /** Fails unfinished jobs past their deadline, which frees a stuck restore lock. */
  async expireOverdue(): Promise<void> {
    const expired = await this.repository.expireOverdueJobs(new Date());
    for (const job of expired) await this.manifests.writeJob(toManifest(job));
  }

  /** After a restore replaced the tables: put jobs back from the bucket. */
  async restoreFromManifest(jobId: number): Promise<void> {
    const m = await this.manifests.readJob(jobId);
    if (!m) return;
    await this.repository.upsertJobFromManifest({
      jobId: m.jobId,
      type: m.type as SystemJobType,
      status: m.status as SystemJobStatus,
      backupId: m.backupId,
      filename: m.filename,
      sizeBytes: m.sizeBytes,
      sha256: m.sha256,
      sourceBranchId: m.sourceBranchId,
      targetBranchId: m.targetBranchId,
      pgVersion: m.pgVersion,
      initiatedBy: m.initiatedBy,
      startedAt: m.startedAt ? new Date(m.startedAt) : null,
      completedAt: m.completedAt ? new Date(m.completedAt) : null,
      error: m.error,
      workflowRunId: m.workflowRunId,
    });
  }
}
