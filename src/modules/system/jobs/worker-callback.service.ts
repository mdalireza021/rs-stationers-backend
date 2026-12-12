import { Injectable, Logger } from '@nestjs/common';
import { workerTokenMatches } from '../adapters/backup-worker.js';
import { ObjectStorage } from '../adapters/object-storage.js';
import { ManifestStore } from '../manifest-store.js';
import { SystemJobsService, toJobDto } from '../system-jobs.service.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import { SystemRepository } from '../system.repository.js';
import type { JobDto, WorkerReportDto } from '../dto/system.dto.js';

const TYPE_OF = { backup: 'BACKUP', restore: 'RESTORE_DUMP' } as const;

/**
 * What a backup or restore worker reports back. The worker proves itself
 * with a token derived from the shared secret, bound to one job and kind.
 */
@Injectable()
export class WorkerCallbackService {
  private readonly logger = new Logger(WorkerCallbackService.name);

  constructor(
    private readonly settings: SystemSettings,
    private readonly jobs: SystemJobsService,
    private readonly repository: SystemRepository,
    private readonly storage: ObjectStorage,
    private readonly manifests: ManifestStore,
  ) {}

  async report(
    jobId: number,
    token: string | undefined,
    report: WorkerReportDto,
  ): Promise<JobDto> {
    const { secret } = this.settings.requireWorker();
    if (!token || !workerTokenMatches(secret, jobId, report.kind, token)) {
      throw new SystemException(SystemErrorCode.InvalidToken);
    }
    let job = await this.jobs.get(jobId);
    if (!job && report.kind === 'restore') {
      // A restore replaced the tables that held this job: bring it back.
      await this.rebuildHistory();
      job = await this.jobs.get(jobId);
    }
    if (!job || job.type !== TYPE_OF[report.kind]) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        `There is no ${report.kind} job ${jobId}`,
      );
    }

    if (report.status === 'RUNNING') {
      return toJobDto(
        await this.jobs.advance(jobId, {
          status: 'RUNNING',
          workflowRunId: report.workflowRunId ?? job.workflowRunId,
        }),
      );
    }
    if (report.status === 'FAILED') {
      const failed = await this.jobs.advance(jobId, {
        status: 'FAILED',
        error: report.error ?? 'The worker reported a failure',
        workflowRunId: report.workflowRunId ?? job.workflowRunId,
        details: report.validation
          ? { validation: report.validation }
          : undefined,
      });
      if (job.backupId && report.kind === 'backup') {
        await this.repository.updateBackup(job.backupId, { status: 'FAILED' });
      }
      return toJobDto(failed);
    }
    return toJobDto(
      report.kind === 'backup'
        ? await this.completeBackup(jobId, report)
        : await this.completeRestore(jobId, report),
    );
  }

  private async completeBackup(jobId: number, report: WorkerReportDto) {
    const job = await this.jobs.require(jobId);
    const backup = job.backupId
      ? await this.repository.findBackup(job.backupId)
      : null;
    if (!backup || !report.sha256 || report.sizeBytes === undefined) {
      return this.jobs.fail(
        jobId,
        'The worker did not report a checksum and size',
      );
    }
    // Cross-check with the bucket: the file must exist and be the size reported.
    const stored = await this.storage.head(backup.storageKey).catch(() => null);
    const problem = !stored
      ? 'The backup file is not in storage'
      : stored.size !== report.sizeBytes
        ? 'The stored size differs from the reported size'
        : stored.sha256 && stored.sha256 !== report.sha256
          ? 'The stored checksum differs from the reported checksum'
          : null;
    if (problem) {
      await this.repository.updateBackup(backup.backupId, { status: 'FAILED' });
      return this.jobs.fail(jobId, problem);
    }
    const updated = await this.repository.updateBackup(backup.backupId, {
      status: 'AVAILABLE',
      verified: true,
      sha256: report.sha256,
      sizeBytes: report.sizeBytes,
      pgVersion: report.pgVersion ?? null,
    });
    if (updated) {
      await this.manifests.writeBackup({
        kind: 'backup',
        backupId: updated.backupId,
        filename: updated.filename,
        storageKey: updated.storageKey,
        sizeBytes: updated.sizeBytes,
        sha256: report.sha256,
        pgVersion: updated.pgVersion,
        sourceBranchId: updated.sourceBranchId,
        createdBy: updated.createdBy,
        createdAt: updated.createdAt.toISOString(),
      });
    }
    return this.jobs.advance(jobId, {
      status: 'COMPLETED',
      sha256: report.sha256,
      sizeBytes: report.sizeBytes,
      pgVersion: report.pgVersion ?? null,
      workflowRunId: report.workflowRunId ?? job.workflowRunId,
    });
  }

  private async completeRestore(jobId: number, report: WorkerReportDto) {
    const job = await this.jobs.require(jobId);
    // The restore may have replaced our tables with the dump's: put history back.
    await this.rebuildHistory();
    return this.jobs.advance(jobId, {
      status: 'COMPLETED',
      workflowRunId: report.workflowRunId ?? job.workflowRunId,
      details: { validation: report.validation ?? null },
    });
  }

  /** Re-creates job rows from the signed manifests in the bucket. */
  async rebuildHistory(): Promise<void> {
    for (const manifest of await this.manifests.readAllJobs()) {
      try {
        await this.jobs.restoreFromManifest(manifest.jobId);
      } catch (error) {
        this.logger.warn(
          `Could not restore job ${manifest.jobId}: ${(error as Error).message}`,
        );
      }
    }
  }
}
