import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../../../database/database.constants.js';
import type { Database } from '../../../database/database.module.js';
import { BackupWorker } from '../adapters/backup-worker.js';
import { NeonApi } from '../adapters/neon-api.js';
import { ObjectStorage } from '../adapters/object-storage.js';
import { toBackupDto } from '../backup/backup.service.js';
import { ManifestStore } from '../manifest-store.js';
import { checkOperations } from '../neon-operations.js';
import { RecoveryPointService } from '../recovery/recovery-point.service.js';
import { ReauthService } from '../reauth.service.js';
import { SystemJobsService, toJobDto } from '../system-jobs.service.js';
import { SystemSettings } from '../system-settings.js';
import {
  MAX_DUMP_BYTES,
  PG_CUSTOM_MAGIC,
  UPLOAD_KEY_PREFIX,
} from '../system.constants.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import {
  SystemRepository,
  type BackupRow,
  type JobRow,
} from '../system.repository.js';
import type {
  CheckDto,
  JobDto,
  RestorePreviewDto,
  RestoreRequestDto,
  RestoreSourceDto,
  UploadUrlDto,
  UploadUrlRequestDto,
} from '../dto/system.dto.js';

const SOURCE_READY = ['VALID', 'AVAILABLE'];

interface ResolvedSource {
  type: RestoreSourceDto['type'];
  label: string;
  backup: BackupRow | null;
  recoveryPointId: string | null;
  timestamp: Date | null;
  checks: CheckDto[];
}

const check = (
  name: string,
  result: CheckDto['result'],
  detail: string,
): CheckDto => ({ name, result, detail });

@Injectable()
export class RestoreService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly repository: SystemRepository,
    private readonly jobs: SystemJobsService,
    private readonly settings: SystemSettings,
    private readonly neon: NeonApi,
    private readonly storage: ObjectStorage,
    private readonly worker: BackupWorker,
    private readonly recovery: RecoveryPointService,
    private readonly reauth: ReauthService,
    private readonly manifests: ManifestStore,
  ) {}

  // ---- uploads ---------------------------------------------------------

  /** Registers a file the administrator will upload, and signs the upload. */
  async createUploadUrl(
    adminId: number,
    form: UploadUrlRequestDto,
  ): Promise<UploadUrlDto> {
    this.settings.requireStorage();
    const storageKey = `${UPLOAD_KEY_PREFIX}${randomUUID()}.dump`;
    const backup = await this.repository.createBackup({
      origin: 'UPLOADED',
      status: 'PENDING_UPLOAD',
      filename: form.filename,
      storageKey,
      sizeBytes: form.sizeBytes,
      sha256: form.sha256,
      createdBy: adminId,
      expiresAt: new Date(
        Date.now() + this.settings.config.retentionDays * 86_400_000,
      ),
    });
    const upload = this.storage.presignUpload(storageKey, {
      sha256Hex: form.sha256,
    });
    return {
      backupId: backup.backupId,
      upload: { ...upload, expiresAt: upload.expiresAt.toISOString() },
    };
  }

  // ---- validation and preview -----------------------------------------

  /** Checks a source and describes what restoring it would do. Changes nothing but the upload's status. */
  async preview(source: RestoreSourceDto): Promise<RestorePreviewDto> {
    const neon = this.settings.requireNeon();
    const resolved = await this.resolve(source);
    const restorable = resolved.checks.every((c) => c.result !== 'failed');
    const consequences = [
      `Every table of branch ${neon.devBranchId} is replaced with the restored data; changes made since are lost.`,
      'A recovery point of the branch as it is now is created first, so this can be undone.',
      'The application is briefly unavailable to its own database sessions while the restore runs.',
      ...(resolved.type === 'BACKUP'
        ? [
            'The backup file is restored with pg_restore --clean into the development database only.',
          ]
        : []),
    ];
    return {
      type: resolved.type,
      source: resolved.label,
      targetBranchId: neon.devBranchId,
      recoveryTimestamp:
        resolved.timestamp?.toISOString() ??
        resolved.backup?.createdAt.toISOString() ??
        null,
      consequences,
      confirmationPhrase: `RESTORE ${neon.devBranchId}`,
      checks: resolved.checks,
      restorable,
      backup: resolved.backup ? toBackupDto(resolved.backup) : null,
    };
  }

  // ---- starting a restore ---------------------------------------------

  async start(
    adminId: number,
    form: RestoreRequestDto,
    idempotencyKey?: string,
  ): Promise<{ job: JobRow; replayed: boolean }> {
    const neon = this.settings.requireNeon();
    const phrase = `RESTORE ${neon.devBranchId}`;
    if (form.confirmation.trim() !== phrase) {
      throw new SystemException(
        SystemErrorCode.ConfirmationMismatch,
        `Type exactly: ${phrase}`,
      );
    }
    await this.reauth.confirm(adminId, form.password);

    await this.jobs.expireOverdue();
    if (!idempotencyKey) {
      const running = await this.repository.findActiveJob([
        'RESTORE_DUMP',
        'RESTORE_RECOVERY_POINT',
      ]);
      if (running) {
        throw new SystemException(
          SystemErrorCode.RestoreInProgress,
          `Restore job ${running.jobId} is still ${running.status}`,
        );
      }
    }
    // Only the development branch, and never a default or protected one.
    const target = await this.neon.getBranch(neon.devBranchId);
    if (!target) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        'The configured development branch does not exist',
      );
    }
    if (target.isDefault || target.isProtected) {
      throw new SystemException(
        SystemErrorCode.ProtectedBranch,
        'The configured restore target is the default or a protected branch',
      );
    }

    const resolved = await this.resolve(form);
    const failed = resolved.checks.filter((c) => c.result === 'failed');
    if (failed.length) {
      throw new SystemException(
        SystemErrorCode.BackupInvalid,
        ...failed.map((c) => `${c.name}: ${c.detail}`),
      );
    }
    const dump = resolved.type === 'BACKUP';
    if (dump) {
      this.settings.requireGithub();
      this.settings.requireWorker();
    }

    const { job, replayed } = await this.jobs.start(
      {
        type: dump ? 'RESTORE_DUMP' : 'RESTORE_RECOVERY_POINT',
        initiatedBy: adminId,
        backupId: resolved.backup?.backupId ?? null,
        filename: resolved.backup?.filename ?? null,
        sha256: resolved.backup?.sha256 ?? null,
        sizeBytes: resolved.backup?.sizeBytes ?? null,
        storageKey: resolved.backup?.storageKey ?? null,
        sourceBranchId:
          resolved.recoveryPointId ??
          resolved.backup?.sourceBranchId ??
          neon.devBranchId,
        targetBranchId: neon.devBranchId,
        idempotencyKey: idempotencyKey ?? null,
        details: {
          source: resolved.label,
          timestamp: resolved.timestamp?.toISOString() ?? null,
        },
      },
      {
        hashOf: {
          type: form.type,
          backupId: form.backupId ?? null,
          recoveryPointId: form.recoveryPointId ?? null,
          timestamp: form.timestamp ?? null,
        },
      },
    );
    if (replayed) return { job, replayed };

    try {
      // Fail closed: no restore without a way back.
      const point = await this.recovery.createFor(adminId, {
        label: 'pre-restore',
        reason: `before restore job ${job.jobId}`,
      });
      if (point.job.status === 'FAILED') {
        throw new SystemException(
          SystemErrorCode.Upstream,
          'The pre-restore recovery point failed',
        );
      }
      const preRestore = {
        preRestoreJobId: point.job.jobId,
        preRestoreRecoveryPointId: point.job.details.recoveryPointId ?? null,
      };
      if (!preRestore.preRestoreRecoveryPointId) {
        throw new SystemException(
          SystemErrorCode.Upstream,
          'The pre-restore recovery point is not ready',
        );
      }
      await this.jobs.advance(job.jobId, { details: preRestore });

      if (dump && resolved.backup) {
        const { callbackBaseUrl } = this.settings.requireWorker();
        await this.worker.dispatch({
          kind: 'restore',
          jobId: job.jobId,
          backupId: resolved.backup.backupId,
          objectKey: resolved.backup.storageKey,
          expectedSha256: resolved.backup.sha256 ?? undefined,
          callbackUrl: `${callbackBaseUrl}/api/v1/internal/system/jobs/${job.jobId}/report`,
        });
        return {
          job: await this.jobs.advance(job.jobId, { status: 'QUEUED' }),
          replayed,
        };
      }
      const sourceBranchId = resolved.recoveryPointId ?? neon.devBranchId;
      const operationIds = await this.neon.restoreBranch({
        branchId: neon.devBranchId,
        sourceBranchId,
        sourceTimestamp: resolved.timestamp ?? undefined,
        // Neon needs a name to keep the old head when restoring a branch's own history.
        preserveUnderName: `rs-recovery-restore-${job.jobId}`,
      });
      return {
        job: await this.jobs.advance(job.jobId, {
          status: 'RUNNING',
          details: { operationIds },
        }),
        replayed,
      };
    } catch (error) {
      throw await this.jobs.failed(job.jobId, error);
    }
  }

  // ---- progress ---------------------------------------------------------

  /** A restore job; Neon-native restores are checked against Neon on each read. */
  async status(jobId: number): Promise<JobDto> {
    let job = await this.jobs.get(jobId);
    if (
      !job ||
      !['RESTORE_DUMP', 'RESTORE_RECOVERY_POINT'].includes(job.type)
    ) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        `There is no restore job ${jobId}`,
      );
    }
    const operationIds = job.details.operationIds as string[] | undefined;
    if (
      job.type === 'RESTORE_RECOVERY_POINT' &&
      job.status === 'RUNNING' &&
      operationIds?.length
    ) {
      const outcome = await checkOperations(this.neon, operationIds);
      if (outcome === 'failed')
        job = await this.jobs.fail(jobId, 'Neon reported the restore failed');
      if (outcome === 'finished') {
        const validation = await this.validateDatabase();
        job = await this.jobs.advance(jobId, {
          status: validation.every((c) => c.result === 'passed')
            ? 'COMPLETED'
            : 'FAILED',
          error: validation.every((c) => c.result === 'passed')
            ? null
            : 'Post-restore validation failed',
          details: { validation },
        });
      }
    }
    return toJobDto(job);
  }

  /** Smoke checks of the database this process is connected to. */
  async validateDatabase(): Promise<CheckDto[]> {
    const checks: CheckDto[] = [];
    const run = async (
      name: string,
      query: ReturnType<typeof sql>,
      ok: (n: number) => boolean,
      detail: string,
    ) => {
      try {
        const result = await this.db.execute(query);
        const row = rowsOf<{ n?: string }>(result)[0];
        const n = Number(row?.n ?? 0);
        checks.push(
          check(name, ok(n) ? 'passed' : 'failed', `${detail}: ${n}`),
        );
      } catch (error) {
        checks.push(
          check(name, 'failed', (error as Error).message.slice(0, 200)),
        );
      }
    };
    await run('connection', sql`select 1 as n`, (n) => n === 1, 'select 1');
    await run(
      'schema',
      sql`select count(*)::text as n from information_schema.tables where table_schema in ('public','catalog')`,
      (n) => n > 20,
      'tables',
    );
    await run(
      'migrations',
      sql`select count(*)::text as n from drizzle.__drizzle_migrations`,
      (n) => n > 0,
      'applied migrations',
    );
    await run(
      'customers',
      sql`select count(*)::text as n from customers`,
      (n) => n >= 0,
      'customers',
    );
    return checks;
  }

  // ---- source resolution ----------------------------------------------

  private async resolve(source: RestoreSourceDto): Promise<ResolvedSource> {
    const neon = this.settings.requireNeon();
    if (source.type === 'BACKUP') {
      if (!source.backupId)
        throw invalid('backupId is required for a BACKUP restore');
      const backup = await this.repository.findBackup(source.backupId);
      if (!backup || backup.status === 'DELETED') {
        throw new SystemException(
          SystemErrorCode.NotFound,
          `There is no backup ${source.backupId}`,
        );
      }
      const validated = await this.validateBackupChecks(backup);
      return {
        type: 'BACKUP',
        label: `dump file ${backup.filename}`,
        backup: validated.backup,
        recoveryPointId: null,
        timestamp: null,
        checks: validated.checks,
      };
    }
    if (source.type === 'RECOVERY_POINT') {
      if (!source.recoveryPointId)
        throw invalid(
          'recoveryPointId is required for a RECOVERY_POINT restore',
        );
      const point = await this.recovery.require(source.recoveryPointId);
      return {
        type: 'RECOVERY_POINT',
        label: `recovery point ${point.name}`,
        backup: null,
        recoveryPointId: point.id,
        timestamp: point.createdAt,
        checks: [
          check(
            'recoveryPoint',
            'passed',
            `${point.name} exists (${point.state})`,
          ),
          check(
            'target',
            point.id === neon.devBranchId ? 'failed' : 'passed',
            point.id === neon.devBranchId
              ? 'cannot restore a branch onto itself'
              : `into ${neon.devBranchId}`,
          ),
        ],
      };
    }
    if (!source.timestamp)
      throw invalid('timestamp is required for a TIMESTAMP restore');
    const at = new Date(source.timestamp);
    const project = await this.neon.getProject();
    const windowMs = (project.historyRetentionSeconds ?? 6 * 3600) * 1000;
    const inWindow =
      at.getTime() <= Date.now() && at.getTime() >= Date.now() - windowMs;
    return {
      type: 'TIMESTAMP',
      label: `${neon.devBranchId} as of ${at.toISOString()}`,
      backup: null,
      recoveryPointId: null,
      timestamp: at,
      checks: [
        check(
          'historyWindow',
          inWindow ? 'passed' : 'failed',
          inWindow
            ? 'inside the Neon history window'
            : `must be in the past and within the last ${Math.round(windowMs / 3_600_000)} hours (the project's history retention)`,
        ),
      ],
    };
  }

  /** The stored file checked against what we know; updates the backup's status. */
  private async validateBackupChecks(
    backup: BackupRow,
  ): Promise<{ backup: BackupRow; checks: CheckDto[] }> {
    const checks: CheckDto[] = [];
    if (
      SOURCE_READY.includes(backup.status) &&
      backup.verified &&
      backup.origin === 'GENERATED'
    ) {
      checks.push(check('origin', 'passed', 'made by this system'));
    }
    const stored = await this.storage.head(backup.storageKey);
    if (!stored) {
      checks.push(
        check('file', 'failed', 'the file is not in storage (upload it first)'),
      );
      return { backup, checks };
    }
    checks.push(check('file', 'passed', `${stored.size} bytes in storage`));

    const sizeOk =
      stored.size > 0 &&
      stored.size <= MAX_DUMP_BYTES &&
      (!backup.sizeBytes || backup.sizeBytes === stored.size);
    checks.push(
      check(
        'size',
        sizeOk ? 'passed' : 'failed',
        sizeOk
          ? 'matches the declared size'
          : `expected ${backup.sizeBytes}, found ${stored.size}`,
      ),
    );

    if (stored.sha256 && backup.sha256) {
      const same = stored.sha256 === backup.sha256;
      checks.push(
        check(
          'checksum',
          same ? 'passed' : 'failed',
          same ? 'SHA-256 matches' : 'SHA-256 differs from the declared value',
        ),
      );
    } else {
      checks.push(
        check(
          'checksum',
          'deferred',
          'the storage keeps no checksum; the worker verifies SHA-256 before it restores',
        ),
      );
    }

    const head = await this.storage.readRange(
      backup.storageKey,
      0,
      PG_CUSTOM_MAGIC.length - 1,
    );
    const magic = head?.toString('latin1') === PG_CUSTOM_MAGIC;
    checks.push(
      check(
        'format',
        magic ? 'passed' : 'failed',
        magic ? 'pg_dump custom format' : 'not a pg_dump custom-format archive',
      ),
    );

    if (backup.origin === 'UPLOADED') {
      const manifest = backup.sha256
        ? await this.manifests.findBackupBySha256(backup.sha256)
        : null;
      checks.push(
        manifest
          ? check(
              'origin',
              'passed',
              `made by this system (backup ${manifest.backupId})`,
            )
          : check(
              'origin',
              'failed',
              'only dump files made by this system can be restored',
            ),
      );
    }

    const failed = checks.some((c) => c.result === 'failed');
    const next = await this.repository.updateBackup(backup.backupId, {
      status: failed
        ? 'INVALID'
        : backup.origin === 'UPLOADED'
          ? 'VALID'
          : backup.status,
      verified: !failed,
      sizeBytes: stored.size,
      validation: { checkedAt: new Date().toISOString(), checks },
    });
    return { backup: next ?? backup, checks };
  }
}

const invalid = (detail: string) =>
  new SystemException(SystemErrorCode.Invalid, detail);

/** The rows of a raw query's result, whichever driver ran it. */
function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return (result as { rows?: T[] }).rows ?? [];
}
