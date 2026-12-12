/** Name prefix of the Neon branches this module creates; only these may be deleted. */
export const RECOVERY_BRANCH_PREFIX = 'rs-recovery-';

/** Object key prefixes in the private bucket. */
export const BACKUP_KEY_PREFIX = 'backups/';
export const UPLOAD_KEY_PREFIX = 'uploads/';
export const MANIFEST_KEY_PREFIX = 'manifests/';

/** Largest .dump the API accepts for upload or restore (a dev database is small). */
export const MAX_DUMP_BYTES = 2 * 1024 * 1024 * 1024;

/** How long a presigned URL works. */
export const PRESIGN_TTL_SECONDS = 300;

/** A restore or backup that has not finished by then is failed, freeing the lock. */
export const JOB_DEADLINE_MS = 90 * 60 * 1000;

/** Largest page the job and backup lists return. */
export const SYSTEM_MAX_PAGE_SIZE = 100;

/** `Idempotency-Key`: 16 to 64 URL-safe characters. */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

/** A Neon branch id. */
export const NEON_BRANCH_ID_PATTERN = /^br-[a-z0-9-]{3,64}$/;

/** First bytes of a pg_dump custom-format archive. */
export const PG_CUSTOM_MAGIC = 'PGDMP';

/** Worker kinds, passed to the workflow as a fixed input. */
export const WORKER_KINDS = ['backup', 'restore'] as const;
export type WorkerKind = (typeof WORKER_KINDS)[number];
