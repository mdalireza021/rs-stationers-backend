import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import {
  CustomerRole,
  hasPermission,
  Permission,
} from '../security/permissions.js';
import {
  toAdminCustomerDto,
  toAdminCustomerSummaryDto,
} from './customer-admin.mapper.js';
import {
  type CustomerAccountChange,
  CustomerRepository,
} from './customer.repository.js';
import type {
  AdminCustomerDto,
  AdminCustomerListQueryDto,
  AdminCustomerPageDto,
} from './dto/admin/admin-customer.dto.js';

export const CUSTOMER_CHANGE_REFUSED_MESSAGE = 'The change is not allowed';

/**
 * Customers for the admin API, as nopCommerce's admin customer list: find
 * them, read everything stored but the password, and manage their roles,
 * whether they may sign in and their sign-in lockout.
 */
@Injectable()
export class CustomerAdminService {
  constructor(private readonly customers: CustomerRepository) {}

  async list(
    query: AdminCustomerListQueryDto,
    now: Date = new Date(),
  ): Promise<AdminCustomerPageDto> {
    const page = await this.customers.findAdminPage(
      {
        text: query.q || undefined,
        role: query.role,
        active:
          query.active === undefined ? undefined : query.active === 'true',
      },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
    );
    return {
      items: page.items.map((customer) =>
        toAdminCustomerSummaryDto(customer, now),
      ),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such customer. */
  async get(
    customerId: number,
    now: Date = new Date(),
  ): Promise<AdminCustomerDto> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw customerNotFound(customerId);
    return toAdminCustomerDto(customer, now);
  }

  /**
   * Replaces the customer's roles; applies on their next request. Every
   * customer keeps `Registered`, and administrators cannot take away their
   * own permission to manage customers, so the store is never left without
   * one by mistake.
   * @throws BadRequestException when the roles break a rule.
   * @throws NotFoundException when there is no such customer.
   */
  async setRoles(
    customerId: number,
    roles: CustomerRole[],
    actingCustomerId: number,
  ): Promise<AdminCustomerDto> {
    const errors: string[] = [];
    if (!roles.includes(CustomerRole.Registered)) {
      errors.push(`roles must include ${CustomerRole.Registered}`);
    }
    if (
      customerId === actingCustomerId &&
      !hasPermission(roles, Permission.ManageCustomers)
    ) {
      errors.push(
        `You cannot take away your own ${Permission.ManageCustomers} permission`,
      );
    }
    if (errors.length) {
      throw new BadRequestException({
        message: CUSTOMER_CHANGE_REFUSED_MESSAGE,
        errors,
      });
    }
    return this.update(customerId, { roles });
  }

  /**
   * Activates or deactivates an account. A deactivated customer cannot sign
   * in, and their tokens are rejected at once. Administrators cannot
   * deactivate themselves.
   * @throws BadRequestException when deactivating one's own account.
   * @throws NotFoundException when there is no such customer.
   */
  async setActive(
    customerId: number,
    active: boolean,
    actingCustomerId: number,
  ): Promise<AdminCustomerDto> {
    if (!active && customerId === actingCustomerId) {
      throw new BadRequestException({
        message: CUSTOMER_CHANGE_REFUSED_MESSAGE,
        errors: ['You cannot deactivate your own account'],
      });
    }
    return this.update(customerId, { active });
  }

  /**
   * Lifts a sign-in lockout after too many wrong passwords, and clears the
   * count of wrong passwords.
   * @throws NotFoundException when there is no such customer.
   */
  unlock(customerId: number): Promise<AdminCustomerDto> {
    return this.update(customerId, {
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
  }

  private async update(
    customerId: number,
    change: CustomerAccountChange,
  ): Promise<AdminCustomerDto> {
    const customer = await this.customers.updateAccount(customerId, change);
    if (!customer) throw customerNotFound(customerId);
    return toAdminCustomerDto(customer, new Date());
  }
}

const customerNotFound = (customerId: number): NotFoundException =>
  new NotFoundException({
    message: 'Customer not found',
    errors: [`There is no customer with id ${customerId}`],
  });
