import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  lt,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { skipOf, type Page, type PageRequest } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  ACTIVE_JOB_STATUSES,
  systemBackups,
  systemDeployments,
  systemJobs,
  type SystemJobStatus,
  type SystemJobType,
} from '../../database/schema/system-jobs.js';
import { canTransition } from './job-state.js';

export type JobRow = typeof systemJobs.$inferSelect;
export type BackupRow = typeof systemBackups.$inferSelect;
export type DeploymentRow = typeof systemDeployments.$inferSelect;

export type NewJob = Omit<
  typeof systemJobs.$inferInsert,
  'jobId' | 'createdAt' | 'updatedAt'
>;

export const RESTORE_LOCK_INDEX = 'system_jobs_one_active_restore_idx';
export const REDEPLOY_LOCK_INDEX = 'system_jobs_one_active_redeploy_idx';
export const IDEMPOTENCY_INDEX = 'system_jobs_idempotency_idx';

export class RestoreLockedError extends Error {}
export class RedeployLockedError extends Error {}
export class IdempotentReplayError extends Error {
  constructor(readonly existing: JobRow) {
    super('replay');
  }
}

export type JobPatch = Partial<
  Omit<JobRow, 'jobId' | 'type' | 'initiatedBy' | 'createdAt' | 'updatedAt'>
>;

@Injectable()
export class SystemRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  // ---- jobs -----------------------------------------------------------

  /**
   * @throws RestoreLockedError when a restore is already unfinished.
   * @throws IdempotentReplayError when the key was used by the same admin.
   */
  async createJob(values: NewJob): Promise<JobRow> {
    const jobId = await this.ids.next(ID_SEQUENCES.SYSTEM_JOB);
    try {
      const [row] = await this.db
        .insert(systemJobs)
        .values({ ...values, jobId })
        .returning();
      return row;
    } catch (error) {
      if (isDuplicateKeyOn(error, RESTORE_LOCK_INDEX)) {
        throw new RestoreLockedError();
      }
      if (isDuplicateKeyOn(error, REDEPLOY_LOCK_INDEX)) {
        throw new RedeployLockedError();
      }
      if (isDuplicateKeyOn(error, IDEMPOTENCY_INDEX) && values.idempotencyKey) {
        const existing = await this.findJobByKey(
          values.initiatedBy,
          values.idempotencyKey,
        );
        if (existing) throw new IdempotentReplayError(existing);
      }
      throw error;
    }
  }

  async findJob(jobId: number): Promise<JobRow | null> {
    const [row] = await this.db
      .select()
      .from(systemJobs)
      .where(eq(systemJobs.jobId, jobId));
    return row ?? null;
  }

  async findJobByKey(initiatedBy: number, key: string): Promise<JobRow | null> {
    const [row] = await this.db
      .select()
      .from(systemJobs)
      .where(
        and(
          eq(systemJobs.initiatedBy, initiatedBy),
          eq(systemJobs.idempotencyKey, key),
        ),
      );
    return row ?? null;
  }

  async findActiveJob(types: SystemJobType[]): Promise<JobRow | null> {
    const [row] = await this.db
      .select()
      .from(systemJobs)
      .where(
        and(
          inArray(systemJobs.type, types),
          inArray(systemJobs.status, [...ACTIVE_JOB_STATUSES]),
        ),
      )
      .orderBy(desc(systemJobs.jobId))
      .limit(1);
    return row ?? null;
  }

  async listJobs(
    filter: { type?: SystemJobType; status?: SystemJobStatus },
    page: PageRequest,
  ): Promise<Page<JobRow>> {
    const where = and(
      filter.type ? eq(systemJobs.type, filter.type) : undefined,
      filter.status ? eq(systemJobs.status, filter.status) : undefined,
    );
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(systemJobs)
        .where(where)
        .orderBy(desc(systemJobs.jobId))
        .limit(page.pageSize)
        .offset(skipOf(page)),
      this.db.select({ n: count() }).from(systemJobs).where(where),
    ]);
    return { items, totalCount: total.n };
  }

  /**
   * Moves a job forward. Returns null when the job is gone or the move is
   * not allowed (a late report on a finished job), leaving it untouched.
   */
  async updateJob(
    jobId: number,
    patch: JobPatch,
    from?: SystemJobStatus,
  ): Promise<JobRow | null> {
    const current = from ?? (await this.findJob(jobId))?.status;
    if (!current) return null;
    if (patch.status && !canTransition(current, patch.status)) return null;
    const [row] = await this.db
      .update(systemJobs)
      .set({ ...patch, updatedAt: new Date() })
      // Guards against a concurrent change after the read above.
      .where(and(eq(systemJobs.jobId, jobId), eq(systemJobs.status, current)))
      .returning();
    return row ?? null;
  }

  /** Fails unfinished jobs past their deadline; frees a stuck restore lock. */
  async expireOverdueJobs(now: Date): Promise<JobRow[]> {
    return this.db
      .update(systemJobs)
      .set({
        status: 'FAILED',
        error: 'The job did not report back before its deadline',
        completedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          inArray(systemJobs.status, [...ACTIVE_JOB_STATUSES]),
          isNotNull(systemJobs.deadlineAt),
          lt(systemJobs.deadlineAt, now),
        ),
      )
      .returning();
  }

  /** Writes a job back from its external manifest after a restore replaced the table. */
  async upsertJobFromManifest(values: typeof systemJobs.$inferInsert) {
    await this.db
      .insert(systemJobs)
      .values(values)
      .onConflictDoUpdate({
        target: systemJobs.jobId,
        set: {
          status: values.status,
          error: values.error,
          completedAt: values.completedAt,
          workflowRunId: values.workflowRunId,
          updatedAt: new Date(),
        },
      });
    await this.ids.ensureAtLeast(ID_SEQUENCES.SYSTEM_JOB, values.jobId ?? 0);
  }

  // ---- backups --------------------------------------------------------

  async createBackup(
    values: Omit<
      typeof systemBackups.$inferInsert,
      'backupId' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<BackupRow> {
    const backupId = await this.ids.next(ID_SEQUENCES.SYSTEM_BACKUP);
    const [row] = await this.db
      .insert(systemBackups)
      .values({ ...values, backupId })
      .returning();
    return row;
  }

  async findBackup(backupId: number): Promise<BackupRow | null> {
    const [row] = await this.db
      .select()
      .from(systemBackups)
      .where(eq(systemBackups.backupId, backupId));
    return row ?? null;
  }

  async findBackupByKey(storageKey: string): Promise<BackupRow | null> {
    const [row] = await this.db
      .select()
      .from(systemBackups)
      .where(eq(systemBackups.storageKey, storageKey));
    return row ?? null;
  }

  async listBackups(page: PageRequest): Promise<Page<BackupRow>> {
    const where: SQL = ne(systemBackups.status, 'DELETED');
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(systemBackups)
        .where(where)
        .orderBy(desc(systemBackups.backupId))
        .limit(page.pageSize)
        .offset(skipOf(page)),
      this.db.select({ n: count() }).from(systemBackups).where(where),
    ]);
    return { items, totalCount: total.n };
  }

  async updateBackup(
    backupId: number,
    patch: Partial<Omit<BackupRow, 'backupId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<BackupRow | null> {
    const [row] = await this.db
      .update(systemBackups)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(systemBackups.backupId, backupId))
      .returning();
    return row ?? null;
  }

  /** Stored bytes of live backups, for the usage report. */
  async backupTotals(): Promise<{ count: number; bytes: number }> {
    const [row] = await this.db
      .select({
        n: count(),
        bytes: sql<string>`coalesce(sum(${systemBackups.sizeBytes}), 0)`,
      })
      .from(systemBackups)
      .where(
        and(
          ne(systemBackups.status, 'DELETED'),
          ne(systemBackups.status, 'FAILED'),
        ),
      );
    return { count: row.n, bytes: Number(row.bytes) };
  }

  // ---- deployments ----------------------------------------------------

  async createDeployment(
    values: Omit<
      typeof systemDeployments.$inferInsert,
      'deploymentId' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<DeploymentRow> {
    const deploymentId = await this.ids.next(ID_SEQUENCES.SYSTEM_DEPLOYMENT);
    const [row] = await this.db
      .insert(systemDeployments)
      .values({ ...values, deploymentId })
      .returning();
    return row;
  }

  async updateDeployment(
    deploymentId: number,
    patch: Partial<
      Omit<DeploymentRow, 'deploymentId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<DeploymentRow | null> {
    const [row] = await this.db
      .update(systemDeployments)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(systemDeployments.deploymentId, deploymentId))
      .returning();
    return row ?? null;
  }

  async listDeployments(page: PageRequest): Promise<Page<DeploymentRow>> {
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(systemDeployments)
        .orderBy(desc(systemDeployments.deploymentId))
        .limit(page.pageSize)
        .offset(skipOf(page)),
      this.db.select({ n: count() }).from(systemDeployments),
    ]);
    return { items, totalCount: total.n };
  }

  async latestDeployment(): Promise<DeploymentRow | null> {
    const [row] = await this.db
      .select()
      .from(systemDeployments)
      .orderBy(desc(systemDeployments.deploymentId))
      .limit(1);
    return row ?? null;
  }
}
