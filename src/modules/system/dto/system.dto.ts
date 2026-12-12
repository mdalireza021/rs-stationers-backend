import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import {
  SYSTEM_JOB_STATUSES,
  SYSTEM_JOB_TYPES,
  type SystemJobStatus,
  type SystemJobType,
  type BackupOrigin,
  type BackupStatus,
  type DeploymentState,
} from '../../../database/schema/system-jobs.js';
import { MAX_DUMP_BYTES, NEON_BRANCH_ID_PATTERN } from '../system.constants.js';

// ---- responses ----------------------------------------------------------

export class JobDto {
  @ApiProperty({ example: 12 }) jobId: number;
  @ApiProperty({ enum: SYSTEM_JOB_TYPES }) type: SystemJobType;
  @ApiProperty({ enum: SYSTEM_JOB_STATUSES }) status: SystemJobStatus;
  @ApiProperty({ type: Number, nullable: true }) backupId: number | null;
  @ApiProperty({ type: String, nullable: true }) filename: string | null;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'Hex SHA-256.' })
  sha256: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'br-dev-123456' })
  sourceBranchId: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'br-dev-123456' })
  targetBranchId: string | null;
  @ApiProperty({ type: String, nullable: true, example: '17.5' })
  pgVersion: string | null;
  @ApiProperty({ type: String, nullable: true }) startedAt: string | null;
  @ApiProperty({ type: String, nullable: true }) completedAt: string | null;
  @ApiProperty({ type: Number, nullable: true }) durationMs: number | null;
  @ApiProperty({ example: 3, description: 'customerId of the administrator.' })
  initiatedBy: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Redacted; never a secret.',
  })
  error: string | null;
  @ApiProperty({ type: String, nullable: true }) workflowRunId: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Facts specific to the job type (recovery point ids, validation results).',
  })
  details: Record<string, unknown>;
}

export class PageMetaDto {
  @ApiProperty() pageNumber: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalCount: number;
  @ApiProperty() totalPages: number;
}

export class JobPageDto extends PageMetaDto {
  @ApiProperty({ type: () => [JobDto] }) items: JobDto[];
}
export class JobResponseDto extends ApiSuccessResponseDto<JobDto> {
  @ApiProperty({ type: () => JobDto }) data: JobDto;
}
export class JobPageResponseDto extends ApiSuccessResponseDto<JobPageDto> {
  @ApiProperty({ type: () => JobPageDto }) data: JobPageDto;
}

export class BackupDto {
  @ApiProperty() backupId: number;
  @ApiProperty({ enum: ['GENERATED', 'UPLOADED'] }) origin: BackupOrigin;
  @ApiProperty({
    enum: [
      'PENDING_UPLOAD',
      'PENDING',
      'RUNNING',
      'AVAILABLE',
      'VALID',
      'INVALID',
      'FAILED',
      'DELETED',
    ],
  })
  status: BackupStatus;
  @ApiProperty({ example: 'rs-stationers-20261212-101500.dump' })
  filename: string;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes: number | null;
  @ApiProperty({ type: String, nullable: true }) sha256: string | null;
  @ApiProperty({ type: String, nullable: true }) pgVersion: string | null;
  @ApiProperty({ type: String, nullable: true }) sourceBranchId: string | null;
  @ApiProperty({
    description: 'True once checksum, format and origin were checked.',
  })
  verified: boolean;
  @ApiProperty({ type: Number, nullable: true }) jobId: number | null;
  @ApiProperty() createdBy: number;
  @ApiProperty() createdAt: string;
  @ApiProperty({ type: String, nullable: true }) expiresAt: string | null;
}
export class BackupPageDto extends PageMetaDto {
  @ApiProperty({ type: () => [BackupDto] }) items: BackupDto[];
}
export class BackupResponseDto extends ApiSuccessResponseDto<BackupDto> {
  @ApiProperty({ type: () => BackupDto }) data: BackupDto;
}
export class BackupPageResponseDto extends ApiSuccessResponseDto<BackupPageDto> {
  @ApiProperty({ type: () => BackupPageDto }) data: BackupPageDto;
}

export class BackupStatusDto {
  @ApiProperty() backupId: number;
  @ApiProperty() status: BackupStatus;
  @ApiProperty({ type: () => JobDto, nullable: true }) job: JobDto | null;
}
export class BackupStatusResponseDto extends ApiSuccessResponseDto<BackupStatusDto> {
  @ApiProperty({ type: () => BackupStatusDto }) data: BackupStatusDto;
}

/** A short-lived signed request to the private bucket. */
export class SignedRequestDto {
  @ApiProperty({
    description: 'Valid for about 5 minutes. Never store or share it.',
  })
  url: string;
  @ApiProperty({ enum: ['GET', 'PUT'] }) method: 'GET' | 'PUT';
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Send these headers exactly as given.',
  })
  headers: Record<string, string>;
  @ApiProperty() expiresAt: string;
}

export class DownloadDto {
  @ApiProperty() backupId: number;
  @ApiProperty() filename: string;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes: number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Verify the file against this after downloading.',
  })
  sha256: string | null;
  @ApiProperty({ type: () => SignedRequestDto }) request: SignedRequestDto;
}
export class DownloadResponseDto extends ApiSuccessResponseDto<DownloadDto> {
  @ApiProperty({ type: () => DownloadDto }) data: DownloadDto;
}

export class RecoveryPointDto {
  @ApiProperty({
    example: 'br-quiet-sun-123456',
    description: 'The Neon branch id.',
  })
  recoveryPointId: string;
  @ApiProperty({ example: 'rs-recovery-20261212-101500-before-import' })
  name: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The branch it was copied from.',
  })
  sourceBranchId: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty({ example: 'ready' }) state: string;
  @ApiProperty() isProtected: boolean;
}
export class RecoveryPointPageDto extends PageMetaDto {
  @ApiProperty({ type: () => [RecoveryPointDto] }) items: RecoveryPointDto[];
}
export class RecoveryPointResponseDto extends ApiSuccessResponseDto<RecoveryPointDto> {
  @ApiProperty({ type: () => RecoveryPointDto }) data: RecoveryPointDto;
}
export class RecoveryPointPageResponseDto extends ApiSuccessResponseDto<RecoveryPointPageDto> {
  @ApiProperty({ type: () => RecoveryPointPageDto }) data: RecoveryPointPageDto;
}

export class UploadUrlDto {
  @ApiProperty() backupId: number;
  @ApiProperty({ type: () => SignedRequestDto }) upload: SignedRequestDto;
}
export class UploadUrlResponseDto extends ApiSuccessResponseDto<UploadUrlDto> {
  @ApiProperty({ type: () => UploadUrlDto }) data: UploadUrlDto;
}

export class CheckDto {
  @ApiProperty({ example: 'checksum' }) name: string;
  @ApiProperty({ enum: ['passed', 'failed', 'deferred'] }) result:
    'passed' | 'failed' | 'deferred';
  @ApiProperty() detail: string;
}

export class RestorePreviewDto {
  @ApiProperty({ enum: ['BACKUP', 'RECOVERY_POINT', 'TIMESTAMP'] })
  type: string;
  @ApiProperty({ example: 'dump file rs-stationers-20261212.dump' })
  source: string;
  @ApiProperty({ example: 'br-dev-123456' }) targetBranchId: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The moment the data returns to.',
  })
  recoveryTimestamp: string | null;
  @ApiProperty({ type: [String] }) consequences: string[];
  @ApiProperty({
    example: 'RESTORE br-dev-123456',
    description: 'Type exactly this to confirm.',
  })
  confirmationPhrase: string;
  @ApiProperty({ type: () => [CheckDto] }) checks: CheckDto[];
  @ApiProperty({
    description: 'False when a check failed: the restore will be refused.',
  })
  restorable: boolean;
  @ApiProperty({ type: () => BackupDto, nullable: true })
  backup: BackupDto | null;
}
export class RestorePreviewResponseDto extends ApiSuccessResponseDto<RestorePreviewDto> {
  @ApiProperty({ type: () => RestorePreviewDto }) data: RestorePreviewDto;
}

export class DeploymentDto {
  @ApiProperty() deploymentId: number;
  @ApiProperty() jobId: number;
  @ApiProperty() triggeredBy: number;
  @ApiProperty() triggeredAt: string;
  @ApiProperty({ example: 'dev' }) branch: string;
  @ApiProperty({ type: String, nullable: true }) vercelDeploymentId:
    string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Deployment URL; may sit behind Vercel Authentication.',
  })
  url: string | null;
  @ApiProperty({
    enum: [
      'TRIGGERED',
      'QUEUED',
      'BUILDING',
      'READY',
      'ERROR',
      'CANCELED',
      'UNKNOWN',
    ],
  })
  state: DeploymentState;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Vercel target; null for a preview deployment.',
  })
  target: string | null;
  @ApiProperty({ type: String, nullable: true }) result: string | null;
  @ApiProperty({ type: String, nullable: true }) healthStatus: string | null;
  @ApiProperty({ type: String, nullable: true }) healthCheckedAt: string | null;
}
export class DeploymentPageDto extends PageMetaDto {
  @ApiProperty({ type: () => [DeploymentDto] }) items: DeploymentDto[];
}
export class DeploymentResponseDto extends ApiSuccessResponseDto<DeploymentDto> {
  @ApiProperty({ type: () => DeploymentDto }) data: DeploymentDto;
}
export class DeploymentPageResponseDto extends ApiSuccessResponseDto<DeploymentPageDto> {
  @ApiProperty({ type: () => DeploymentPageDto }) data: DeploymentPageDto;
}

export class HealthDto {
  @ApiProperty() ok: boolean;
  @ApiProperty({ type: Number, nullable: true }) statusCode: number | null;
  @ApiProperty() latencyMs: number;
  @ApiProperty() detail: string;
  @ApiProperty() checkedAt: string;
}
export class HealthResponseDto extends ApiSuccessResponseDto<HealthDto> {
  @ApiProperty({ type: () => HealthDto }) data: HealthDto;
}

export class ApplicationStatusDto {
  @ApiProperty({
    example: 'vercel',
    description: 'The adapter that restarts the app.',
  })
  manager: string;
  @ApiProperty({ example: 'dev' }) branch: string;
  @ApiProperty({
    description: 'Whether a redeploy can be triggered on this server.',
  })
  redeployConfigured: boolean;
  @ApiProperty({ type: () => DeploymentDto, nullable: true })
  latestDeployment: DeploymentDto | null;
  @ApiProperty({ description: 'Seconds between two redeploy requests.' })
  cooldownSeconds: number;
}
export class ApplicationStatusResponseDto extends ApiSuccessResponseDto<ApplicationStatusDto> {
  @ApiProperty({ type: () => ApplicationStatusDto }) data: ApplicationStatusDto;
}

export class SystemOverviewDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'boolean' },
    description: 'Which integrations are set up; never a value.',
  })
  integrations: Record<string, boolean>;
  @ApiProperty() retentionDays: number;
  @ApiProperty() backupCount: number;
  @ApiProperty() backupBytes: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Bytes counted in the bucket itself, when storage is set up.',
  })
  bucketBytes: number | null;
}
export class SystemOverviewResponseDto extends ApiSuccessResponseDto<SystemOverviewDto> {
  @ApiProperty({ type: () => SystemOverviewDto }) data: SystemOverviewDto;
}

// ---- requests -----------------------------------------------------------

export class CreateBackupDto {
  @ApiPropertyOptional({ maxLength: 120, example: 'before the price update' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  note?: string;
}

export class CreateRecoveryPointDto {
  @ApiPropertyOptional({
    example: 'before-import',
    description:
      'Lower case letters, digits and hyphens; added to the generated branch name.',
  })
  @IsOptional()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'label may only contain lower case letters, digits and hyphens',
  })
  @MaxLength(32)
  label?: string;
}

export class ConfirmQueryDto {
  @ApiProperty({
    description: 'Repeat the id of what you delete, as typed confirmation.',
    example: '12',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  confirm: string;
}

export class UploadUrlRequestDto {
  @ApiProperty({
    example: 'rs-stationers-20261212.dump',
    description: 'Must end in .dump.',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.dump$/, {
    message: 'filename must be a plain name ending in .dump',
  })
  filename: string;

  @ApiProperty({ maximum: MAX_DUMP_BYTES })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_DUMP_BYTES)
  sizeBytes: number;

  @ApiProperty({
    example: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    description:
      'Hex SHA-256 of the file. The bucket rejects an upload that differs.',
  })
  @Matches(/^[0-9a-f]{64}$/, {
    message: 'sha256 must be 64 lower case hex characters',
  })
  sha256: string;
}

export const RESTORE_SOURCES = [
  'BACKUP',
  'RECOVERY_POINT',
  'TIMESTAMP',
] as const;
export type RestoreSourceType = (typeof RESTORE_SOURCES)[number];

export class RestoreSourceDto {
  @ApiProperty({ enum: RESTORE_SOURCES })
  @IsIn(RESTORE_SOURCES)
  type: RestoreSourceType;

  @ApiPropertyOptional({ description: 'For BACKUP.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  backupId?: number;

  @ApiPropertyOptional({
    description: 'For RECOVERY_POINT: a Neon branch id.',
    example: 'br-quiet-sun-123456',
  })
  @IsOptional()
  @Matches(NEON_BRANCH_ID_PATTERN, {
    message: 'recoveryPointId is not a Neon branch id',
  })
  recoveryPointId?: string;

  @ApiPropertyOptional({
    description:
      'For TIMESTAMP: an ISO 8601 moment inside the Neon history window.',
    example: '2026-12-12T09:00:00Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  timestamp?: string;
}

export class RestorePreviewRequestDto extends RestoreSourceDto {}

export class RestoreRequestDto extends RestoreSourceDto {
  @ApiProperty({
    example: 'RESTORE br-dev-123456',
    description:
      'The `confirmationPhrase` of the preview, typed by the administrator.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(80)
  confirmation: string;

  @ApiProperty({
    description: "The administrator's own password (re-authentication).",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}

export class JobListQueryDto extends IntersectionType(AdminPageQueryDto) {
  @ApiPropertyOptional({ enum: SYSTEM_JOB_TYPES })
  @IsOptional()
  @IsIn(SYSTEM_JOB_TYPES)
  type?: SystemJobType;

  @ApiPropertyOptional({ enum: SYSTEM_JOB_STATUSES })
  @IsOptional()
  @IsIn(SYSTEM_JOB_STATUSES)
  status?: SystemJobStatus;
}

export class RedeployRequestDto {
  @ApiProperty({
    example: 'REDEPLOY dev',
    description:
      'Typed confirmation: `REDEPLOY <branch>` (see `GET /application/status`).',
  })
  @IsString()
  @MaxLength(80)
  confirmation: string;
}

export class WorkerReportDto {
  @ApiProperty({ enum: ['backup', 'restore'] })
  @IsIn(['backup', 'restore'])
  kind: 'backup' | 'restore';

  @ApiProperty({ enum: ['RUNNING', 'COMPLETED', 'FAILED'] })
  @IsIn(['RUNNING', 'COMPLETED', 'FAILED'])
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  workflowRunId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/)
  sha256?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sizeBytes?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  pgVersion?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  error?: string;
  @ApiPropertyOptional({ description: 'Post-restore validation results.' })
  @IsOptional()
  validation?: Record<string, unknown>;
}
