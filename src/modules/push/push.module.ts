import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { EmailModule } from '../email/email.module.js';
import { MobileApiModule } from '../mobile-api/mobile-api.module.js';
import { MobileDeviceDataModule } from '../mobile-api/mobile-device-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminPushTemplateController } from './admin-push-template.controller.js';
import { AdminPushController } from './admin-push.controller.js';
import { FcmService } from './fcm.service.js';
import { PushItemResolver } from './push-item.resolver.js';
import { PushNotificationRepository } from './push-notification.repository.js';
import { PushTemplateAdminService } from './push-template-admin.service.js';
import { PushTemplateRepository } from './push-template.repository.js';
import { PushService } from './push.service.js';

/**
 * Android push over Firebase Cloud Messaging: order updates, administrators'
 * campaigns and templates, and the history of what was sent.
 */
@Module({
  imports: [
    IdSequenceModule,
    // Product, category and brand checks for the item a push opens.
    CatalogModule,
    // Pushes are sent after the response, by its background work.
    EmailModule,
    // The Firebase service account.
    MobileApiModule,
    // The devices to send to.
    MobileDeviceDataModule,
    // Whether push is on.
    SettingsModule,
  ],
  controllers: [AdminPushController, AdminPushTemplateController],
  providers: [
    FcmService,
    PushService,
    PushItemResolver,
    PushNotificationRepository,
    PushTemplateRepository,
    PushTemplateAdminService,
  ],
  exports: [PushService],
})
export class PushModule {}
