import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { AdminEmailController } from './admin-email.controller.js';
import { AdminMessageTemplateController } from './admin-message-template.controller.js';
import { BackgroundWork, DetachedBackgroundWork } from './background-work.js';
import { EmailAdminService } from './email-admin.service.js';
import { EmailDispatcher } from './email-dispatcher.service.js';
import { EmailJobsController } from './email-jobs.controller.js';
import { EmailOutbox } from './email-outbox.service.js';
import { EmailSender, SmtpEmailSender } from './email-sender.js';
import { MessageTemplateAdminService } from './message-template-admin.service.js';
import { MessageTemplateRepository } from './message-template.repository.js';
import { MessageTemplateService } from './message-template.service.js';
import { QueuedEmailRepository } from './queued-email.repository.js';
import {
  MessageTemplateRecord,
  MessageTemplateSchema,
} from './schemas/message-template.schema.js';
import {
  QueuedEmail,
  QueuedEmailSchema,
} from './schemas/queued-email.schema.js';

/**
 * Email: the outbox features queue emails in (`EmailOutbox`), which sends
 * them over SMTP right after the response, the job that retries what
 * failed, the admin message queue, and the message templates that word the
 * emails. Email is off, and nothing is queued, until SMTP_HOST is set.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: QueuedEmail.name, schema: QueuedEmailSchema },
      { name: MessageTemplateRecord.name, schema: MessageTemplateSchema },
    ]),
    IdSequenceModule,
  ],
  controllers: [
    EmailJobsController,
    AdminEmailController,
    AdminMessageTemplateController,
  ],
  providers: [
    EmailOutbox,
    EmailDispatcher,
    EmailAdminService,
    QueuedEmailRepository,
    MessageTemplateRepository,
    MessageTemplateService,
    MessageTemplateAdminService,
    CronSecretGuard,
    { provide: EmailSender, useClass: SmtpEmailSender },
    { provide: BackgroundWork, useClass: DetachedBackgroundWork },
  ],
  exports: [EmailOutbox],
})
export class EmailModule {}
