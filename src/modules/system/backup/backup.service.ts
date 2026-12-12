import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { totalPages } from '../../../common/paging.js';
import { BackupWorker } from '../adapters/backup-worker.js';
import { ObjectStorage } from '../adapters/object-storage.js';
import { SystemJobsService, toJobDto } from '../system-jobs.service.js';
import { SystemSettings } from '../system-settings.js';
import { BACKUP_KEY_PREFIX } from '../system.constants.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import {
  SystemRepository,
  type BackupRow,
  type JobRow,
} from '../system.repository.js';
import type {
  BackupDto,
  BackupPageDto,
  BackupStatusDto,
  DownloadDto,
} from '../dto/system.dto.js';

export const toBackupDto = (b: BackupRow): BackupDto => ({
  backupId: b.backupId,
  origin: b.origin,
  status: b.status,
  filename: b.filename,
  sizeBytes: b.sizeBytes,
  sha256: b.sha256,
  pgVersion: b.pgVersion,
  sourceBranchId: b.sourceBranchId,
  verified: b.verified,
  jobId: b.jobId,
  createdBy: b.createdBy,
  createdAt: b.createdAt.toISOString(),
  expiresAt: b.expiresAt?.toISOString() ?? null,
});

const stamp = (d: Date) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
const READY = ['AVAILABLE', 'VALID'];

@Injectable()
export class BackupService {
  constructor(
    private readonly repository: SystemRepository,
    private readonly jobs: SystemJobsService,
    private readonly settings: SystemSettings,
    private readonly storage: ObjectStorage,
    private readonly worker: BackupWorker,
  ) {}

  /** Queues a pg_dump on the worker and returns its job at once. */
  async create(
    adminId: number,
    note: string | undefined,
    idempotencyKey?: string,
  ): Promise<{ job: JobRow; replayed: boolean }> {
    const neon = this.settings.requireNeon();
    this.settings.requireStorage();
    this.settings.requireGithub();
    const { callbackBaseUrl } = this.settings.requireWorker();

    await this.jobs.expireOverdue();
    if (!idempotencyKey) {
      const running = await this.repository.findActiveJob(['BACKUP']);
      if (running) {
        throw new SystemException(
          SystemErrorCode.JobInProgress,
          `Backup job ${running.jobId} is still ${running.status}`,
        );
      }
    }
    const now = new Date();
    const filename = `rs-stationers-${stamp(now)}.dump`;
    const storageKey = `${BACKUP_KEY_PREFIX}${now.getUTCFullYear()}/${randomUUID()}.dump`;
    const { job, replayed } = await this.jobs.start(
      {
        type: 'BACKUP',
        initiatedBy: adminId,
        sourceBranchId: neon.devBranchId,
        filename,
        storageKey,
        idempotencyKey: idempotencyKey ?? null,
        details: note ? { note } : {},
      },
      { hashOf: { type: 'BACKUP', note: note ?? null } },
    );
    if (replayed) return { job, replayed };

    const expiresAt = new Date(
      now.getTime() + this.settings.config.retentionDays * 86_400_000,
    );
    const backup = await this.repository.createBackup({
      origin: 'GENERATED',
      status: 'PENDING',
      filename,
      storageKey,
      sourceBranchId: neon.devBranchId,
      jobId: job.jobId,
      createdBy: adminId,
      expiresAt,
    });
    await this.jobs.advance(job.jobId, { backupId: backup.backupId });
    try {
      await this.worker.dispatch({
        kind: 'backup',
        jobId: job.jobId,
        backupId: backup.backupId,
        objectKey: storageKey,
        callbackUrl: `${callbackBaseUrl}/api/v1/internal/system/jobs/${job.jobId}/report`,
      });
    } catch (error) {
      await this.repository.updateBackup(backup.backupId, { status: 'FAILED' });
      throw await this.jobs.failed(job.jobId, error);
    }
    const queued = await this.jobs.advance(job.jobId, { status: 'QUEUED' });
    return { job: queued, replayed };
  }

  async list(page: {
    pageNumber: number;
    pageSize: number;
  }): Promise<BackupPageDto> {
    const result = await this.repository.listBackups(page);
    return {
      ...page,
      totalCount: result.totalCount,
      totalPages: totalPages(result.totalCount, page.pageSize),
      items: result.items.map(toBackupDto),
    };
  }

  async require(backupId: number): Promise<BackupRow> {
    const backup = await this.repository.findBackup(backupId);
    if (!backup || backup.status === 'DELETED') {
      throw new SystemException(
        SystemErrorCode.NotFound,
        `There is no backup ${backupId}`,
      );
    }
    return backup;
  }

  async get(backupId: number): Promise<BackupDto> {
    return toBackupDto(await this.require(backupId));
  }

  async status(backupId: number): Promise<BackupStatusDto> {
    const backup = await this.require(backupId);
    const job = backup.jobId ? await this.jobs.get(backup.jobId) : null;
    if (
      job &&
      job.status === 'FAILED' &&
      backup.status !== 'FAILED' &&
      backup.origin === 'GENERATED'
    ) {
      await this.repository.updateBackup(backupId, { status: 'FAILED' });
      backup.status = 'FAILED';
    }
    return { backupId, status: backup.status, job: job ? toJobDto(job) : null };
  }

  /** A five-minute signed download URL; the file is checked to exist first. */
  async download(backupId: number): Promise<DownloadDto> {
    const backup = await this.require(backupId);
    if (!READY.includes(backup.status) || !backup.sha256) {
      throw new SystemException(
        SystemErrorCode.BackupNotReady,
        `Backup ${backupId} is ${backup.status}`,
      );
    }
    const stored = await this.storage.head(backup.storageKey);
    if (!stored) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        'The backup file is no longer in storage',
      );
    }
    const request = this.storage.presignDownload(
      backup.storageKey,
      backup.filename,
    );
    return {
      backupId,
      filename: backup.filename,
      sizeBytes: backup.sizeBytes,
      sha256: backup.sha256,
      request: { ...request, expiresAt: request.expiresAt.toISOString() },
    };
  }

  /** Deletes the file and marks the backup deleted. The history row stays. */
  async delete(
    adminId: number,
    backupId: number,
    confirm: string,
  ): Promise<JobRow> {
    const backup = await this.require(backupId);
    if (confirm !== String(backupId)) {
      throw new SystemException(
        SystemErrorCode.ConfirmationMismatch,
        `Type the backup id (${backupId}) to confirm`,
      );
    }
    if (backup.status === 'PENDING' || backup.status === 'RUNNING') {
      throw new SystemException(
        SystemErrorCode.JobInProgress,
        'The backup is still being made',
      );
    }
    const restoring = await this.repository.findActiveJob(['RESTORE_DUMP']);
    if (restoring?.backupId === backupId) {
      throw new SystemException(
        SystemErrorCode.RestoreInProgress,
        'This backup is being restored',
      );
    }
    const { job } = await this.jobs.start(
      {
        type: 'BACKUP_DELETE',
        initiatedBy: adminId,
        backupId,
        filename: backup.filename,
      },
      { hashOf: { type: 'BACKUP_DELETE', backupId, nonce: randomUUID() } },
    );
    try {
      await this.storage.delete(backup.storageKey);
      await this.repository.updateBackup(backupId, {
        status: 'DELETED',
        deletedAt: new Date(),
      });
      return await this.jobs.advance(job.jobId, { status: 'COMPLETED' });
    } catch (error) {
      throw await this.jobs.failed(job.jobId, error);
    }
  }
}
