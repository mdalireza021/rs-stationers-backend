import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CustomerModule } from '../customer/customer.module.js';
import { AdminFirebaseServiceAccountController } from './admin-firebase-service-account.controller.js';
import { AdminMobileDeviceController } from './admin-mobile-device.controller.js';
import { AppStartController } from './app-start.controller.js';
import { AppStartService } from './app-start.service.js';
import { FirebaseServiceAccountRepository } from './firebase-service-account.repository.js';
import { FirebaseServiceAccountService } from './firebase-service-account.service.js';
import { MobileDeviceAdminService } from './mobile-device-admin.service.js';
import { MobileDeviceDataModule } from './mobile-device-data.module.js';
import {
  FirebaseServiceAccountRecord,
  FirebaseServiceAccountSchema,
} from './schemas/firebase-service-account.schema.js';

/** The mobile app's devices and its Firebase credentials. */
@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: FirebaseServiceAccountRecord.name,
        schema: FirebaseServiceAccountSchema,
      },
    ]),
    MobileDeviceDataModule,
    // Checks Tokens, and names the customers on devices.
    CustomerModule,
  ],
  controllers: [
    AppStartController,
    AdminMobileDeviceController,
    AdminFirebaseServiceAccountController,
  ],
  providers: [
    AppStartService,
    MobileDeviceAdminService,
    FirebaseServiceAccountRepository,
    FirebaseServiceAccountService,
  ],
})
export class MobileApiModule {}
