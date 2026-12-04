import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DirectoryModule } from '../directory/directory.module.js';
import { ShoppingCartDataModule } from '../shopping-cart/shopping-cart-data.module.js';
import { CustomerController } from './customer.controller.js';
import { CustomerSessionService } from './customer-session.service.js';
import { CustomerRepository } from './customer.repository.js';
import { CustomerService } from './customer.service.js';
import { PasswordHasher } from './password-hasher.js';
import { Customer, CustomerSchema } from './schemas/customer.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
    ]),
    IdSequenceModule,
    // Profiles offer and check districts and cities from the directory.
    DirectoryModule,
    // Signing in moves the device's guest cart to the customer.
    ShoppingCartDataModule,
    // For CustomerTokenService.
    AuthModule,
  ],
  controllers: [CustomerController],
  providers: [
    CustomerService,
    CustomerRepository,
    PasswordHasher,
    CustomerSessionService,
  ],
  // Lets the shopping cart check that a Token still belongs to an account.
  exports: [CustomerSessionService],
})
export class CustomerModule {}
