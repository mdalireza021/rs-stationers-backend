import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { AdminPageQueryDto } from '../../common/dto/admin-page-query.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { AuditRead } from '../activity-log/activity-log.decorators.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { RateLimit, RATE_LIMITS } from '../rate-limit/rate-limit.decorator.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { ApplicationService } from './application/application.service.js';
import { BackupService } from './backup/backup.service.js';
import {
  ApplicationStatusDto,
  ApplicationStatusResponseDto,
  BackupDto,
  BackupPageDto,
  BackupPageResponseDto,
  BackupResponseDto,
  BackupStatusDto,
  BackupStatusResponseDto,
  ConfirmQueryDto,
  CreateBackupDto,
  CreateRecoveryPointDto,
  DeploymentPageDto,
  DeploymentPageResponseDto,
  DownloadDto,
  DownloadResponseDto,
  HealthDto,
  HealthResponseDto,
  JobDto,
  JobListQueryDto,
  JobPageDto,
  JobPageResponseDto,
  JobResponseDto,
  RecoveryPointDto,
  RecoveryPointPageDto,
  RecoveryPointPageResponseDto,
  RecoveryPointResponseDto,
  RedeployRequestDto,
  RestorePreviewDto,
  RestorePreviewRequestDto,
  RestorePreviewResponseDto,
  RestoreRequestDto,
  SystemOverviewDto,
  SystemOverviewResponseDto,
  UploadUrlDto,
  UploadUrlRequestDto,
  UploadUrlResponseDto,
} from './dto/system.dto.js';
import { RecoveryPointService } from './recovery/recovery-point.service.js';
import { RestoreService } from './restore/restore.service.js';
import { ObjectStorage } from './adapters/object-storage.js';
import { SystemJobsService, toJobDto } from './system-jobs.service.js';
import { SystemSettings } from './system-settings.js';
import {
  ApiIdempotencyKey,
  BAD_REQUEST_DOCS,
  idempotencyKeyOf,
  SystemRoutes,
} from './system.decorators.js';
import { SystemRepository } from './system.repository.js';
import { BACKUP_KEY_PREFIX } from './system.constants.js';
import { toDeploymentDto } from './application/application.service.js';

const NOTE = (permission: Permission) =>
  `Requires the \`deviceId\` header and the \`Token\` of a customer with the \`${permission}\` permission.`;
const docs = (description: string) => ({
  description,
  type: ApiErrorResponseDto,
});
const idParam = (name: string) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1,
  });
const NOT_FOUND = ApiNotFoundResponse(docs('`SYSTEM_NOT_FOUND`.'));

// ---------------------------------------------------------------------------

@ApiTags(API_TAGS.ADMIN_SYSTEM_JOBS)
@SystemRoutes()
@RequirePermission(Permission.SystemJobsRead)
@RateLimit(RATE_LIMITS.systemRead)
@Controller('admin/system')
export class AdminSystemJobsController {
  constructor(
    private readonly jobs: SystemJobsService,
    private readonly settings: SystemSettings,
    private readonly repository: SystemRepository,
    private readonly storage: ObjectStorage,
  ) {}

  @Get('overview')
  @ResponseMessage('System overview')
  @ApiOperation({
    summary: 'Which system integrations are set up, and backup storage use',
    description: `${NOTE(Permission.SystemJobsRead)} Only true/false per integration, never a value.`,
  })
  @ApiOkResponse({ type: SystemOverviewResponseDto })
  async overview(): Promise<SystemOverviewDto> {
    const totals = await this.repository.backupTotals();
    let bucketBytes: number | null = null;
    if (this.settings.config.storage) {
      bucketBytes = await this.storage
        .usage(BACKUP_KEY_PREFIX)
        .then((u) => u.bytes)
        .catch(() => null);
    }
    return {
      integrations: this.settings.status(),
      retentionDays: this.settings.config.retentionDays,
      backupCount: totals.count,
      backupBytes: totals.bytes,
      bucketBytes,
    };
  }

  @Get('jobs')
  @ResponseMessage('System jobs')
  @ApiOperation({
    summary: 'List backup, restore, recovery point and redeploy jobs',
    description: `${NOTE(Permission.SystemJobsRead)} Newest first. Filter with \`type\` and \`status\`.`,
  })
  @ApiOkResponse({ type: JobPageResponseDto })
  @BAD_REQUEST_DOCS
  list(@Query() query: JobListQueryDto): Promise<JobPageDto> {
    return this.jobs.list(
      { type: query.type, status: query.status },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
    );
  }

  @Get('jobs/:jobId')
  @ResponseMessage('System job')
  @ApiOperation({
    summary: 'Get a job',
    description: NOTE(Permission.SystemJobsRead),
  })
  @idParam('jobId')
  @ApiOkResponse({ type: JobResponseDto })
  @NOT_FOUND
  async get(
    @Param('jobId', ParsePositiveIntPipe) jobId: number,
  ): Promise<JobDto> {
    return toJobDto(await this.jobs.require(jobId));
  }
}

// ---------------------------------------------------------------------------

@ApiTags(API_TAGS.ADMIN_SYSTEM_BACKUPS)
@SystemRoutes()
@Controller('admin/system/database/backups')
export class AdminBackupsController {
  constructor(private readonly backups: BackupService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemWrite)
  @ResponseMessage('Backup queued')
  @ApiOperation({
    summary: 'Start a portable PostgreSQL backup',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Queues a \`pg_dump -Fc\` of the development branch on the worker and returns the job at once (202). Poll \`GET /admin/system/database/backups/{id}/status\` with the \`backupId\` of the job until it is \`COMPLETED\` or \`FAILED\`.`,
  })
  @ApiIdempotencyKey()
  @ApiAcceptedResponse({ type: JobResponseDto })
  @BAD_REQUEST_DOCS
  @ApiConflictResponse(
    docs('`SYSTEM_JOB_IN_PROGRESS`: a backup is still running.'),
  )
  @ApiUnprocessableEntityResponse(docs('`SYSTEM_IDEMPOTENCY_CONFLICT`.'))
  async create(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: CreateBackupDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<JobDto> {
    const { job } = await this.backups.create(
      admin.customerId,
      form.note,
      idempotencyKeyOf(key),
    );
    return toJobDto(job);
  }

  @Get()
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Backups')
  @ApiOperation({
    summary: 'List backups',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Newest first; deleted backups are left out.`,
  })
  @ApiOkResponse({ type: BackupPageResponseDto })
  @BAD_REQUEST_DOCS
  list(@Query() query: AdminPageQueryDto): Promise<BackupPageDto> {
    return this.backups.list(query);
  }

  @Get(':id')
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Backup')
  @ApiOperation({
    summary: 'Get a backup',
    description: NOTE(Permission.SystemDatabaseBackup),
  })
  @idParam('id')
  @ApiOkResponse({ type: BackupResponseDto })
  @NOT_FOUND
  get(@Param('id', ParsePositiveIntPipe) id: number): Promise<BackupDto> {
    return this.backups.get(id);
  }

  @Get(':id/status')
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Backup status')
  @ApiOperation({
    summary: 'Poll a backup and its job',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Poll every 3-5 seconds.`,
  })
  @idParam('id')
  @ApiOkResponse({ type: BackupStatusResponseDto })
  @NOT_FOUND
  status(
    @Param('id', ParsePositiveIntPipe) id: number,
  ): Promise<BackupStatusDto> {
    return this.backups.status(id);
  }

  @Get(':id/download')
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemWrite)
  @AuditRead()
  @ResponseMessage('Download URL')
  @ApiOperation({
    summary: 'Get a five-minute download URL',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Returns a signed URL of the private bucket; GET it without any other header, then compare the file's SHA-256 with \`sha256\`. The URL is never stored or logged.`,
  })
  @idParam('id')
  @ApiOkResponse({ type: DownloadResponseDto })
  @NOT_FOUND
  @ApiConflictResponse(docs('`SYSTEM_BACKUP_NOT_READY`.'))
  download(
    @Param('id', ParsePositiveIntPipe) id: number,
  ): Promise<DownloadDto> {
    return this.backups.download(id);
  }

  @Delete(':id')
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemSensitive)
  @ResponseMessage('Backup deleted')
  @ApiOperation({
    summary: 'Delete a backup file',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Removes the file from storage; the history row stays as \`DELETED\`. Pass \`?confirm=<id>\` (the backup id typed again).`,
  })
  @idParam('id')
  @ApiOkResponse({ type: JobResponseDto })
  @NOT_FOUND
  @BAD_REQUEST_DOCS
  async delete(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Param('id', ParsePositiveIntPipe) id: number,
    @Query() query: ConfirmQueryDto,
  ): Promise<JobDto> {
    return toJobDto(
      await this.backups.delete(admin.customerId, id, query.confirm),
    );
  }
}

// ---------------------------------------------------------------------------

@ApiTags(API_TAGS.ADMIN_SYSTEM_RECOVERY)
@SystemRoutes()
@Controller('admin/system/database/recovery-points')
export class AdminRecoveryPointsController {
  constructor(private readonly points: RecoveryPointService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemWrite)
  @ResponseMessage('Recovery point requested')
  @ApiOperation({
    summary: 'Create a Neon recovery point',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Copies the development branch into a new Neon branch named \`rs-recovery-<time>[-label]\`. Neon plans limit the number of branches; a refusal is \`SYSTEM_PLAN_LIMIT\`. The job's \`details.recoveryPointId\` is the new id.`,
  })
  @ApiIdempotencyKey()
  @ApiAcceptedResponse({ type: JobResponseDto })
  @BAD_REQUEST_DOCS
  @ApiConflictResponse(docs('`SYSTEM_PLAN_LIMIT`.'))
  async create(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: CreateRecoveryPointDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<JobDto> {
    const { job } = await this.points.createFor(admin.customerId, {
      label: form.label,
      idempotencyKey: idempotencyKeyOf(key),
    });
    return toJobDto(job);
  }

  @Get()
  @RequirePermission(Permission.SystemDatabaseRecoveryRead)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Recovery points')
  @ApiOperation({
    summary: 'List recovery points',
    description: `${NOTE(Permission.SystemDatabaseRecoveryRead)} Read from Neon; only branches this system created. Newest first.`,
  })
  @ApiOkResponse({ type: RecoveryPointPageResponseDto })
  @BAD_REQUEST_DOCS
  list(@Query() query: AdminPageQueryDto): Promise<RecoveryPointPageDto> {
    return this.points.list(query);
  }

  @Get(':id')
  @RequirePermission(Permission.SystemDatabaseRecoveryRead)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Recovery point')
  @ApiOperation({
    summary: 'Get a recovery point',
    description: NOTE(Permission.SystemDatabaseRecoveryRead),
  })
  @ApiParam({ name: 'id', example: 'br-quiet-sun-123456' })
  @ApiOkResponse({ type: RecoveryPointResponseDto })
  @NOT_FOUND
  @BAD_REQUEST_DOCS
  get(@Param('id') id: string): Promise<RecoveryPointDto> {
    return this.points.get(id);
  }

  @Delete(':id')
  @RequirePermission(Permission.SystemDatabaseRecoveryManage)
  @RateLimit(RATE_LIMITS.systemSensitive)
  @ResponseMessage('Recovery point deleted')
  @ApiOperation({
    summary: 'Delete a recovery point',
    description: `${NOTE(Permission.SystemDatabaseRecoveryManage)} Super administrators only. Pass \`?confirm=<id>\`. The default, protected and development branches and branches this system did not create are refused (\`SYSTEM_PROTECTED_BRANCH\` / \`SYSTEM_NOT_FOUND\`).`,
  })
  @ApiParam({ name: 'id', example: 'br-quiet-sun-123456' })
  @ApiIdempotencyKey()
  @ApiOkResponse({ type: JobResponseDto })
  @NOT_FOUND
  @BAD_REQUEST_DOCS
  async delete(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Param('id') id: string,
    @Query() query: ConfirmQueryDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<JobDto> {
    return toJobDto(
      await this.points.delete(
        admin.customerId,
        id,
        query.confirm,
        idempotencyKeyOf(key),
      ),
    );
  }
}

// ---------------------------------------------------------------------------

@ApiTags(API_TAGS.ADMIN_SYSTEM_RESTORE)
@SystemRoutes()
@Controller('admin/system/database/restore')
export class AdminRestoreController {
  constructor(private readonly restore: RestoreService) {}

  @Post('upload-url')
  @RequirePermission(Permission.SystemDatabaseBackup)
  @RateLimit(RATE_LIMITS.systemWrite)
  @ResponseMessage('Upload URL')
  @ApiOperation({
    summary: 'Get a signed URL to upload a .dump file',
    description: `${NOTE(Permission.SystemDatabaseBackup)} Declare the file name, size and SHA-256. PUT the raw file to \`upload.url\` with exactly \`upload.headers\` within five minutes (the bucket refuses a body whose checksum differs), then call \`POST /restore/validate\` with the \`backupId\`.`,
  })
  @ApiOkResponse({ type: UploadUrlResponseDto })
  @BAD_REQUEST_DOCS
  uploadUrl(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: UploadUrlRequestDto,
  ): Promise<UploadUrlDto> {
    return this.restore.createUploadUrl(admin.customerId, form);
  }

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.SystemDatabaseRestore)
  @RateLimit(RATE_LIMITS.systemWrite)
  @ResponseMessage('Restore preview')
  @ApiOperation({
    summary: 'Validate a restore source and preview its consequences',
    description: `${NOTE(Permission.SystemDatabaseRestore)} \`type\` is BACKUP (a \`backupId\`, e.g. an uploaded file), RECOVERY_POINT (a \`recoveryPointId\`) or TIMESTAMP. Returns the checks, the source and target branches, the consequences and the \`confirmationPhrase\` to type. Changes nothing except marking an uploaded file VALID or INVALID.`,
  })
  @ApiOkResponse({ type: RestorePreviewResponseDto })
  @BAD_REQUEST_DOCS
  @NOT_FOUND
  validate(@Body() form: RestorePreviewRequestDto): Promise<RestorePreviewDto> {
    return this.restore.preview(form);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission(Permission.SystemDatabaseRestore)
  @RateLimit(RATE_LIMITS.systemSensitive)
  @ResponseMessage('Restore started')
  @ApiOperation({
    summary: 'Restore the development database',
    description: `${NOTE(Permission.SystemDatabaseRestore)} Super administrators only. Needs the typed \`confirmation\` and the administrator's \`password\`. Creates a pre-restore recovery point first (if that fails, nothing is restored), then restores into the configured development branch only. One restore at a time (409 \`SYSTEM_RESTORE_IN_PROGRESS\`). Returns the job (202); poll \`GET /restore/{jobId}\`.`,
  })
  @ApiIdempotencyKey()
  @ApiAcceptedResponse({ type: JobResponseDto })
  @BAD_REQUEST_DOCS
  @ApiConflictResponse(docs('`SYSTEM_RESTORE_IN_PROGRESS`.'))
  async start(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: RestoreRequestDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<JobDto> {
    const { job } = await this.restore.start(
      admin.customerId,
      form,
      idempotencyKeyOf(key),
    );
    return toJobDto(job);
  }

  @Get(':jobId')
  @RequirePermission(Permission.SystemDatabaseRestore)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Restore job')
  @ApiOperation({
    summary: 'Poll a restore job',
    description: `${NOTE(Permission.SystemDatabaseRestore)} Poll every 3-5 seconds. \`details.preRestoreRecoveryPointId\` is the way back.`,
  })
  @idParam('jobId')
  @ApiOkResponse({ type: JobResponseDto })
  @NOT_FOUND
  status(@Param('jobId', ParsePositiveIntPipe) jobId: number): Promise<JobDto> {
    return this.restore.status(jobId);
  }
}

// ---------------------------------------------------------------------------

@ApiTags(API_TAGS.ADMIN_SYSTEM_APPLICATION)
@SystemRoutes()
@Controller('admin/system/application')
export class AdminApplicationController {
  constructor(private readonly application: ApplicationService) {}

  @Get('status')
  @RequirePermission(Permission.SystemApplicationRead)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Application status')
  @ApiOperation({
    summary: 'Latest development deployment',
    description: `${NOTE(Permission.SystemApplicationRead)} Refreshed from Vercel when the API token is set.`,
  })
  @ApiOkResponse({ type: ApplicationStatusResponseDto })
  status(): Promise<ApplicationStatusDto> {
    return this.application.status();
  }

  @Post('redeploy')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission(Permission.SystemApplicationRedeploy)
  @RateLimit(RATE_LIMITS.systemSensitive)
  @ResponseMessage('Redeploy triggered')
  @ApiOperation({
    summary: 'Redeploy the development application',
    description: `${NOTE(Permission.SystemApplicationRedeploy)} Super administrators only. Triggers the Vercel deploy hook of the development branch (never production). Needs \`confirmation: "REDEPLOY <branch>"\`. One at a time and not again within the cooldown (429 \`SYSTEM_REDEPLOY_COOLDOWN\`). This is a redeploy, not an operating system restart.`,
  })
  @ApiIdempotencyKey()
  @ApiAcceptedResponse({ type: JobResponseDto })
  @BAD_REQUEST_DOCS
  async redeploy(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Body() form: RedeployRequestDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<JobDto> {
    const { job } = await this.application.redeploy(
      admin.customerId,
      form.confirmation,
      idempotencyKeyOf(key),
    );
    return job;
  }

  @Get('deployments')
  @RequirePermission(Permission.SystemApplicationRead)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Deployments')
  @ApiOperation({
    summary: 'Deployment trigger history',
    description: NOTE(Permission.SystemApplicationRead),
  })
  @ApiOkResponse({ type: DeploymentPageResponseDto })
  @BAD_REQUEST_DOCS
  deployments(@Query() query: AdminPageQueryDto): Promise<DeploymentPageDto> {
    return this.application.list(query);
  }

  @Get('health')
  @RequirePermission(Permission.SystemApplicationRead)
  @RateLimit(RATE_LIMITS.systemRead)
  @ResponseMessage('Application health')
  @ApiOperation({
    summary: 'Call the application health URL',
    description: `${NOTE(Permission.SystemApplicationRead)} Calls \`APP_HEALTH_URL\`.`,
  })
  @ApiOkResponse({ type: HealthResponseDto })
  health(): Promise<HealthDto> {
    return this.application.health();
  }
}

export { toDeploymentDto };
