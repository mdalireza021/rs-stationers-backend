import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { AdminEmailController } from './admin-email.controller.js';
import { EmailAdminService } from './email-admin.service.js';
import { EmailDispatcher } from './email-dispatcher.service.js';
import { EmailJobsController } from './email-jobs.controller.js';
import { EmailOutbox } from './email-outbox.service.js';
import { EmailSender, SmtpEmailSender } from './email-sender.js';
import { QueuedEmailRepository } from './queued-email.repository.js';
import {
  QueuedEmail,
  QueuedEmailSchema,
} from './schemas/queued-email.schema.js';

/**
 * Email: the outbox features queue emails in (`EmailOutbox`), the job that
 * sends them over SMTP, and the admin message queue. Email is off, and
 * nothing is queued, until SMTP_HOST is set.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: QueuedEmail.name, schema: QueuedEmailSchema },
    ]),
    IdSequenceModule,
  ],
  controllers: [EmailJobsController, AdminEmailController],
  providers: [
    EmailOutbox,
    EmailDispatcher,
    EmailAdminService,
    QueuedEmailRepository,
    CronSecretGuard,
    { provide: EmailSender, useClass: SmtpEmailSender },
  ],
  exports: [EmailOutbox],
})
export class EmailModule {}
