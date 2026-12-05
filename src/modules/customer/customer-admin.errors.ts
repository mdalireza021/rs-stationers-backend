import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import type { CustomerRepository } from './customer.repository.js';
import type { Customer } from './schemas/customer.schema.js';

export const CUSTOMER_CHANGE_REFUSED_MESSAGE = 'The change is not allowed';
export const CUSTOMER_DELETED_MESSAGE = 'The customer was deleted';

export const customerNotFound = (customerId: number): NotFoundException =>
  new NotFoundException({
    message: 'Customer not found',
    errors: [`There is no customer with id ${customerId}`],
  });

export const customerDeleted = (customerId: number): ConflictException =>
  new ConflictException({
    message: CUSTOMER_DELETED_MESSAGE,
    errors: [
      `Customer ${customerId} was deleted; a deleted customer cannot change`,
    ],
  });

export const changeRefused = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: CUSTOMER_CHANGE_REFUSED_MESSAGE, errors });

export const adminValidationFailed = (errors: string[]): BadRequestException =>
  new BadRequestException({ message: VALIDATION_ERROR_MESSAGE, errors });

/**
 * The customer, if it may change.
 * @throws NotFoundException when there is no such customer.
 * @throws ConflictException when an administrator deleted it.
 */
export async function findLiveCustomer(
  customers: CustomerRepository,
  customerId: number,
): Promise<Customer> {
  const customer = await customers.findByCustomerId(customerId);
  if (!customer) throw customerNotFound(customerId);
  if (customer.deleted) throw customerDeleted(customerId);
  return customer;
}

/**
 * Why a write that only changes customers not deleted found nothing: the
 * customer is gone (404) or was deleted (409).
 */
export async function missingOrDeleted(
  customers: CustomerRepository,
  customerId: number,
): Promise<never> {
  await findLiveCustomer(customers, customerId);
  // Not there for the write, yet there now: it can only have been missing.
  throw customerNotFound(customerId);
}
