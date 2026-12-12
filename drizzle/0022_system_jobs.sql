CREATE TABLE "system_backups" (
	"backup_id" integer PRIMARY KEY NOT NULL,
	"origin" text NOT NULL,
	"status" text NOT NULL,
	"filename" text NOT NULL,
	"storage_key" text NOT NULL,
	"size_bytes" bigint,
	"sha256" text,
	"pg_version" text,
	"source_branch_id" text,
	"verified" boolean DEFAULT false NOT NULL,
	"validation" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"job_id" integer,
	"created_by" integer NOT NULL,
	"expires_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_backups_origin_check" CHECK (origin in ('GENERATED', 'UPLOADED')),
	CONSTRAINT "system_backups_status_check" CHECK (status in ('PENDING_UPLOAD', 'PENDING', 'RUNNING', 'AVAILABLE', 'VALID', 'INVALID', 'FAILED', 'DELETED'))
);
--> statement-breakpoint
CREATE TABLE "system_deployments" (
	"deployment_id" integer PRIMARY KEY NOT NULL,
	"job_id" integer NOT NULL,
	"triggered_by" integer NOT NULL,
	"triggered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"branch" text NOT NULL,
	"vercel_deployment_id" text,
	"url" text,
	"state" text NOT NULL,
	"target" text,
	"result" text,
	"health_status" text,
	"health_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_deployments_state_check" CHECK (state in ('TRIGGERED', 'QUEUED', 'BUILDING', 'READY', 'ERROR', 'CANCELED', 'UNKNOWN'))
);
--> statement-breakpoint
CREATE TABLE "system_jobs" (
	"job_id" integer PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"backup_id" integer,
	"filename" text,
	"size_bytes" bigint,
	"sha256" text,
	"source_branch_id" text,
	"target_branch_id" text,
	"pg_version" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"duration_ms" integer,
	"initiated_by" integer NOT NULL,
	"error" text,
	"storage_key" text,
	"workflow_run_id" text,
	"deadline_at" timestamp with time zone,
	"idempotency_key" text,
	"request_hash" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_jobs_type_check" CHECK (type in ('BACKUP', 'BACKUP_DELETE', 'RECOVERY_POINT_CREATE', 'RECOVERY_POINT_DELETE', 'RESTORE_DUMP', 'RESTORE_RECOVERY_POINT', 'REDEPLOY')),
	CONSTRAINT "system_jobs_status_check" CHECK (status in ('PENDING', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "system_backups_storage_key_idx" ON "system_backups" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "system_backups_created_idx" ON "system_backups" USING btree ("backup_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "system_deployments_triggered_idx" ON "system_deployments" USING btree ("deployment_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "system_jobs_created_idx" ON "system_jobs" USING btree ("job_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "system_jobs_type_status_idx" ON "system_jobs" USING btree ("type","status");--> statement-breakpoint
CREATE UNIQUE INDEX "system_jobs_idempotency_idx" ON "system_jobs" USING btree ("initiated_by","idempotency_key") WHERE "system_jobs"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "system_jobs_one_active_restore_idx" ON "system_jobs" USING btree ((1)) WHERE "system_jobs"."type" in ('RESTORE_DUMP', 'RESTORE_RECOVERY_POINT') and "system_jobs"."status" in ('PENDING', 'QUEUED', 'RUNNING');--> statement-breakpoint
CREATE UNIQUE INDEX "system_jobs_one_active_redeploy_idx" ON "system_jobs" USING btree ((1)) WHERE "system_jobs"."type" = 'REDEPLOY' and "system_jobs"."status" in ('PENDING', 'QUEUED', 'RUNNING');