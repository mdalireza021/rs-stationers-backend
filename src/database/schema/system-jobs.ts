/**
 * System management: backup, restore and redeploy jobs, the portable backup
 * files and the deployment history.
 *
 * These tables live in the database that restores overwrite, so they are not
 * the only record: every job is mirrored as a manifest in object storage and
 * put back after a restore (see `SystemManifestStore`).
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { timestamps, tstz } from './common.js';

export const SYSTEM_JOB_TYPES = [
  'BACKUP',
  'BACKUP_DELETE',
  'RECOVERY_POINT_CREATE',
  'RECOVERY_POINT_DELETE',
  'RESTORE_DUMP',
  'RESTORE_RECOVERY_POINT',
  'REDEPLOY',
] as const;
export type SystemJobType = (typeof SYSTEM_JOB_TYPES)[number];

export const SYSTEM_JOB_STATUSES = [
  'PENDING',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
] as const;
export type SystemJobStatus = (typeof SYSTEM_JOB_STATUSES)[number];

/** Statuses of a job that is still going. */
export const ACTIVE_JOB_STATUSES: readonly SystemJobStatus[] = [
  'PENDING',
  'QUEUED',
  'RUNNING',
];

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`);

export const systemJobs = pgTable(
  'system_jobs',
  {
    jobId: integer('job_id').primaryKey(),
    type: text('type').$type<SystemJobType>().notNull(),
    status: text('status').$type<SystemJobStatus>().notNull(),
    /** The portable backup this job creates, restores or deletes. */
    backupId: integer('backup_id'),
    filename: text('filename'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    sha256: text('sha256'),
    /** Neon branch ids (`br-...`): where data came from and where it went. */
    sourceBranchId: text('source_branch_id'),
    targetBranchId: text('target_branch_id'),
    pgVersion: text('pg_version'),
    startedAt: tstz('started_at'),
    completedAt: tstz('completed_at'),
    durationMs: integer('duration_ms'),
    /** `customerId` of the administrator who started it. */
    initiatedBy: integer('initiated_by').notNull(),
    /** Already redacted: never a connection string, token or signed URL. */
    error: text('error'),
    /** Object key in the private bucket, never a URL. */
    storageKey: text('storage_key'),
    workflowRunId: text('workflow_run_id'),
    /** After this time an unfinished job is failed, which frees the restore lock. */
    deadlineAt: tstz('deadline_at'),
    idempotencyKey: text('idempotency_key'),
    requestHash: text('request_hash'),
    /** Type specific facts: recovery point ids, validation results, deployment urls. */
    details: jsonb('details')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    ...timestamps,
  },
  (t) => [
    check('system_jobs_type_check', inList('type', SYSTEM_JOB_TYPES)),
    check('system_jobs_status_check', inList('status', SYSTEM_JOB_STATUSES)),
    index('system_jobs_created_idx').on(t.jobId.desc()),
    index('system_jobs_type_status_idx').on(t.type, t.status),
    uniqueIndex('system_jobs_idempotency_idx')
      .on(t.initiatedBy, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    // The restore lock: at most one unfinished restore, whatever its source.
    uniqueIndex('system_jobs_one_active_restore_idx')
      .on(sql`(1)`)
      .where(
        sql`${t.type} in ('RESTORE_DUMP', 'RESTORE_RECOVERY_POINT') and ${t.status} in ('PENDING', 'QUEUED', 'RUNNING')`,
      ),
    // One redeploy at a time, also across serverless instances.
    uniqueIndex('system_jobs_one_active_redeploy_idx')
      .on(sql`(1)`)
      .where(
        sql`${t.type} = 'REDEPLOY' and ${t.status} in ('PENDING', 'QUEUED', 'RUNNING')`,
      ),
  ],
);

export const BACKUP_ORIGINS = ['GENERATED', 'UPLOADED'] as const;
export type BackupOrigin = (typeof BACKUP_ORIGINS)[number];

/** `PENDING_UPLOAD` and `VALIDATING` only apply to files an administrator uploads. */
export const BACKUP_STATUSES = [
  'PENDING_UPLOAD',
  'PENDING',
  'RUNNING',
  'AVAILABLE',
  'VALID',
  'INVALID',
  'FAILED',
  'DELETED',
] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

export const systemBackups = pgTable(
  'system_backups',
  {
    backupId: integer('backup_id').primaryKey(),
    origin: text('origin').$type<BackupOrigin>().notNull(),
    status: text('status').$type<BackupStatus>().notNull(),
    filename: text('filename').notNull(),
    storageKey: text('storage_key').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    /** Hex SHA-256 of the file; for an upload, what the client declared until verified. */
    sha256: text('sha256'),
    pgVersion: text('pg_version'),
    sourceBranchId: text('source_branch_id'),
    /** True once the stored file's checksum, format and origin were checked. */
    verified: boolean('verified').notNull().default(false),
    validation: jsonb('validation')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    jobId: integer('job_id'),
    createdBy: integer('created_by').notNull(),
    expiresAt: tstz('expires_at'),
    deletedAt: tstz('deleted_at'),
    ...timestamps,
  },
  (t) => [
    check('system_backups_origin_check', inList('origin', BACKUP_ORIGINS)),
    check('system_backups_status_check', inList('status', BACKUP_STATUSES)),
    uniqueIndex('system_backups_storage_key_idx').on(t.storageKey),
    index('system_backups_created_idx').on(t.backupId.desc()),
  ],
);

export const DEPLOYMENT_STATES = [
  'TRIGGERED',
  'QUEUED',
  'BUILDING',
  'READY',
  'ERROR',
  'CANCELED',
  'UNKNOWN',
] as const;
export type DeploymentState = (typeof DEPLOYMENT_STATES)[number];

export const systemDeployments = pgTable(
  'system_deployments',
  {
    deploymentId: integer('deployment_id').primaryKey(),
    jobId: integer('job_id').notNull(),
    triggeredBy: integer('triggered_by').notNull(),
    triggeredAt: tstz('triggered_at').notNull().defaultNow(),
    branch: text('branch').notNull(),
    /** Vercel's id (`dpl_...`), once the API shows the deployment. */
    vercelDeploymentId: text('vercel_deployment_id'),
    url: text('url'),
    state: text('state').$type<DeploymentState>().notNull(),
    /** Vercel's target: `production` is a red flag for a development hook. */
    target: text('target'),
    result: text('result'),
    healthStatus: text('health_status'),
    healthCheckedAt: tstz('health_checked_at'),
    ...timestamps,
  },
  (t) => [
    check('system_deployments_state_check', inList('state', DEPLOYMENT_STATES)),
    index('system_deployments_triggered_idx').on(t.deploymentId.desc()),
  ],
);
