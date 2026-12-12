import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { PasswordHasher } from '../customer/password-hasher.js';
import {
  ApplicationManager,
  VercelApplicationManager,
} from './adapters/application-manager.js';
import { BackupWorker, GithubActionsWorker } from './adapters/backup-worker.js';
import { HttpNeonApi, NeonApi } from './adapters/neon-api.js';
import { ObjectStorage, S3ObjectStorage } from './adapters/object-storage.js';
import { ApplicationService } from './application/application.service.js';
import { BackupService } from './backup/backup.service.js';
import { WorkerCallbackService } from './jobs/worker-callback.service.js';
import { ManifestStore } from './manifest-store.js';
import { RecoveryPointService } from './recovery/recovery-point.service.js';
import { ReauthService } from './reauth.service.js';
import { RestoreService } from './restore/restore.service.js';
import { SecretRedactor } from './secret-redactor.js';
import {
  AdminApplicationController,
  AdminBackupsController,
  AdminRecoveryPointsController,
  AdminRestoreController,
  AdminSystemJobsController,
} from './system-admin.controllers.js';
import { SystemEnabledGuard } from './system-enabled.guard.js';
import { SystemJobsService } from './system-jobs.service.js';
import { SystemSettings } from './system-settings.js';
import { SystemRepository } from './system.repository.js';
import { SystemWorkerController } from './worker-callback.controller.js';

/**
 * Development/test system management: portable backups, Neon recovery
 * points, restore, and redeploying the application. Each external service
 * sits behind an abstract class bound here, so a dedicated server can replace
 * GitHub Actions (BackupWorker) or Vercel (ApplicationManager) without
 * changing the admin API.
 */
@Module({
  imports: [IdSequenceModule, CustomerModule],
  controllers: [
    AdminSystemJobsController,
    AdminBackupsController,
    AdminRecoveryPointsController,
    AdminRestoreController,
    AdminApplicationController,
    SystemWorkerController,
  ],
  providers: [
    SystemSettings,
    SecretRedactor,
    SystemEnabledGuard,
    SystemRepository,
    SystemJobsService,
    ManifestStore,
    ReauthService,
    PasswordHasher,
    BackupService,
    RecoveryPointService,
    RestoreService,
    ApplicationService,
    WorkerCallbackService,
    { provide: NeonApi, useClass: HttpNeonApi },
    { provide: ObjectStorage, useClass: S3ObjectStorage },
    { provide: BackupWorker, useClass: GithubActionsWorker },
    { provide: ApplicationManager, useClass: VercelApplicationManager },
  ],
})
export class SystemModule {}
