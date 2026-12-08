import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AuthModule } from '../auth/auth.module.js';
import { DirectoryModule } from '../directory/directory.module.js';
import { EmailModule } from '../email/email.module.js';
import { MobileDeviceDataModule } from '../mobile-api/mobile-device-data.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShoppingCartDataModule } from '../shopping-cart/shopping-cart-data.module.js';
import { AdminCustomerAddressController } from './admin-customer-address.controller.js';
import { AdminCustomerController } from './admin-customer.controller.js';
import { CustomerAddressAdminService } from './customer-address-admin.service.js';
import { CustomerAddressController } from './customer-address.controller.js';
import { CustomerAddressService } from './customer-address.service.js';
import { CustomerAdminService } from './customer-admin.service.js';
import { CustomerController } from './customer.controller.js';
import { CustomerSessionService } from './customer-session.service.js';
import { CustomerRepository } from './customer.repository.js';
import { CustomerService } from './customer.service.js';
import { PasswordHasher } from './password-hasher.js';
import { PasswordRecoveryController } from './password-recovery.controller.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { Customer, CustomerSchema } from './schemas/customer.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
    ]),
    // Public ids, and the counter document that guards the last administrator.
    IdSequenceModule,
    // Profiles offer and check districts and cities from the directory.
    DirectoryModule,
    // Address rules and the address book's size.
    SettingsModule,
    // Signing in moves the device's guest cart to the customer; deleting a
    // customer empties theirs.
    ShoppingCartDataModule,
    // For CustomerTokenService.
    AuthModule,
    // Password recovery emails its link.
    EmailModule,
    // Registered phones follow sign-ins and sign-outs.
    MobileDeviceDataModule,
  ],
  controllers: [
    CustomerController,
    CustomerAddressController,
    PasswordRecoveryController,
    AdminCustomerController,
    AdminCustomerAddressController,
  ],
  providers: [
    CustomerService,
    CustomerAddressService,
    CustomerAdminService,
    CustomerAddressAdminService,
    PasswordRecoveryService,
    CustomerRepository,
    PasswordHasher,
    CustomerSessionService,
    TransactionRunner,
  ],
  // Lets the shopping cart check that a Token still belongs to an account;
  // other admin areas read customers.
  exports: [CustomerSessionService, CustomerRepository],
})
export class CustomerModule {}
