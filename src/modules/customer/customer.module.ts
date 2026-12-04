import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { CustomerController } from './customer.controller.js';
import { CustomerSessionService } from './customer-session.service.js';
import { CustomerRepository } from './customer.repository.js';
import { CustomerService } from './customer.service.js';
import { PasswordHasher } from './password-hasher.js';
import { Counter, CounterSchema } from './schemas/counter.schema.js';
import { Customer, CustomerSchema } from './schemas/customer.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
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
