import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type StreamableFile,
} from '@nestjs/common';
import { csvExport, EXPORT_READ_LIMIT } from '../../common/csv/csv-export.js';
import { RetryLaterException } from '../../common/exceptions/retry-later.exception.js';
import { totalPages } from '../../common/paging.js';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DirectoryService } from '../directory/directory.service.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import {
  CustomerRole,
  hasPermission,
  Permission,
  rolesOf,
} from '../security/permissions.js';
import { CartCleanupService } from '../shopping-cart/cart-cleanup.service.js';
import { DeviceAssociationService } from '../mobile-api/device-association.service.js';
import { cartOwner } from '../shopping-cart/cart-owner.js';
import {
  adminValidationFailed,
  CUSTOMER_CHANGE_REFUSED_MESSAGE,
  changeRefused,
  customerNotFound,
  findLiveCustomer,
  missingOrDeleted,
} from './customer-admin.errors.js';
import {
  toAdminCustomerDto,
  toAdminCustomerSummaryDto,
} from './customer-admin.mapper.js';
import { normalizeProfile } from './customer.mapper.js';
import {
  ADMIN_FIELDS,
  validateCustomerProfile,
} from './customer-profile.validator.js';
import { CUSTOMER_EXPORT_COLUMNS } from './customer-export.js';
import {
  type AdminCustomerQuery,
  type CustomerAccountChange,
  type CustomerContactField,
  CustomerRepository,
  DuplicateCustomerContactError,
} from './customer.repository.js';
import type {
  AdminCustomerCreateFormDto,
  AdminCustomerProfileFormDto,
} from './dto/admin/admin-customer-form.dto.js';
import type {
  AdminCustomerDto,
  AdminCustomerFilterQueryDto,
  AdminCustomerListQueryDto,
  AdminCustomerPageDto,
} from './dto/admin/admin-customer.dto.js';
import { queueEmailChangedNotice } from './email-changed-email.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import { PasswordHasher } from './password-hasher.js';
import {
  PASSWORD_RECOVERY_COOLDOWN_MS,
  PasswordRecoveryService,
} from './password-recovery.service.js';
import type { Customer } from './schemas/customer.schema.js';

export { CUSTOMER_CHANGE_REFUSED_MESSAGE } from './customer-admin.errors.js';
export const LAST_ADMIN_ERROR = `Another active customer must keep the ${Permission.ManageCustomers} permission`;
export const RECOVERY_UNAVAILABLE_MESSAGE =
  'Password recovery is not available';
export const RECOVERY_SENT_LATELY_MESSAGE = 'A recovery link was sent lately';

/**
 * Customers for the admin API, as nopCommerce's admin customers: find them,
 * read everything stored but the password, create and edit them, manage
 * their roles, whether they may sign in, their sign-in lockout and their
 * password, and delete them.
 *
 * Deleting keeps the record, as nopCommerce does, for the orders and reports
 * that refer to it; a deleted customer cannot sign in or change again.
 */
@Injectable()
export class CustomerAdminService {
  private readonly logger = new Logger(CustomerAdminService.name);

  constructor(
    private readonly customers: CustomerRepository,
    private readonly transactions: TransactionRunner,
    private readonly directory: DirectoryService,
    private readonly passwords: PasswordHasher,
    private readonly recovery: PasswordRecoveryService,
    private readonly outbox: EmailOutbox,
    private readonly carts: CartCleanupService,
    private readonly devices: DeviceAssociationService,
  ) {}

  async list(
    query: AdminCustomerListQueryDto,
    now: Date = new Date(),
  ): Promise<AdminCustomerPageDto> {
    const page = await this.customers.findAdminPage(customerQuery(query), {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
    });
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
  /**
   * Every customer that passes the filters, newest first, as a CSV file:
   * without passwords or addresses.
   * @throws PayloadTooLargeException when there are too many.
   */
  async export(
    query: AdminCustomerFilterQueryDto,
    now: Date = new Date(),
  ): Promise<StreamableFile> {
    const customers = await this.customers.findAdminExport(
      customerQuery(query),
      EXPORT_READ_LIMIT,
    );
    return csvExport('customers', CUSTOMER_EXPORT_COLUMNS, customers, now);
  }

  /**
   * A customer, deleted or not.
   * @throws NotFoundException when there is no such customer.
   */
  async get(
    customerId: number,
    now: Date = new Date(),
  ): Promise<AdminCustomerDto> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw customerNotFound(customerId);
    return toAdminCustomerDto(customer, now);
  }

  /**
   * Creates a customer, as registering does but without signing in. Without
   * a password the customer cannot sign in until they set one with a
   * recovery link.
   * @throws BadRequestException when the profile or roles break a rule.
   * @throws ConflictException when the email or phone is already registered.
   */
  async create(
    form: AdminCustomerCreateFormDto,
    now: Date = new Date(),
  ): Promise<AdminCustomerDto> {
    const roles = form.roles ?? [CustomerRole.Registered];
    const profile = normalizeProfile(form);
    const errors = await this.profileErrors(profile, now);
    if (!roles.includes(CustomerRole.Registered)) {
      errors.push(`roles must include ${CustomerRole.Registered}`);
    }
    if (errors.length) throw adminValidationFailed(errors);
    await this.assertContactAvailable(profile);

    const passwordHash = form.password
      ? await this.passwords.hash(form.password)
      : null;
    const customer = await this.withConflictHandling(() =>
      this.customers.create(profile, passwordHash, {
        roles,
        active: form.active ?? true,
      }),
    );
    return toAdminCustomerDto(customer, now);
  }

  /**
   * Replaces the customer's profile. A new email drops a pending recovery
   * link and the sign-in lockout, and the old address is told. Your own
   * email changes from your account, with your password.
   * @throws BadRequestException when the profile breaks a rule.
   * @throws ConflictException when the email or phone belongs to another
   *   customer, or the customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  async update(
    customerId: number,
    form: AdminCustomerProfileFormDto,
    actingCustomerId: number,
    now: Date = new Date(),
  ): Promise<AdminCustomerDto> {
    await this.assertMayManage(customerId, actingCustomerId);
    const current = await findLiveCustomer(this.customers, customerId);
    const profile = normalizeProfile(form);
    const errors = await this.profileErrors(profile, now);
    if (errors.length) throw adminValidationFailed(errors);

    const emailChanged = profile.email !== current.email;
    if (emailChanged && customerId === actingCustomerId) {
      throw changeRefused(
        'Change your own email from your account, with your password',
      );
    }
    await this.assertContactAvailable(profile, customerId);

    const customer = await this.withConflictHandling(() =>
      this.customers.updateProfile(customerId, profile, { emailChanged }),
    );
    if (!customer) return missingOrDeleted(this.customers, customerId);
    if (emailChanged && current.email) {
      await queueEmailChangedNotice(
        this.outbox,
        this.logger,
        { ...customer, previousEmail: current.email },
        now,
      );
    }
    return toAdminCustomerDto(customer, now);
  }

  /**
   * Deletes the account, keeping the record for its orders: it is signed
   * out everywhere and cannot sign in again, its email and phone are free
   * for a new account, and its address book, cart and wishlist go. You
   * cannot delete yourself, nor the last other active customer who may
   * manage customers.
   * @throws BadRequestException when deleting one's own account.
   * @throws ConflictException when it would leave no one to manage
   *   customers, or the customer was deleted already.
   * @throws NotFoundException when there is no such customer.
   */
  async remove(
    customerId: number,
    actingCustomerId: number,
    now: Date = new Date(),
  ): Promise<void> {
    if (customerId === actingCustomerId) {
      throw changeRefused('You cannot delete your own account');
    }
    await this.assertMayManage(customerId, actingCustomerId);
    const deleted = await this.keepingAnAdmin(customerId, (session) =>
      this.customers.softDelete(customerId, now, session),
    );
    if (!deleted) return missingOrDeleted(this.customers, customerId);
    await this.discardCarts(customerId);
    await this.devices.signedOutEverywhere(customerId);
  }

  /**
   * A super administrator's account (profile, roles, password, state) may
   * only be changed by another super administrator: otherwise an
   * administrator could take over the account that outranks them.
   * @throws ForbiddenException when the acting customer is not one.
   */
  private async assertMayManage(
    customerId: number,
    actingCustomerId: number,
  ): Promise<void> {
    if (customerId === actingCustomerId) return;
    const target = await this.customers.findByCustomerId(customerId);
    if (!rolesOf(target ?? {}).includes(CustomerRole.SuperAdministrators)) {
      return;
    }
    const actor = await this.customers.findByCustomerId(actingCustomerId);
    if (!rolesOf(actor ?? {}).includes(CustomerRole.SuperAdministrators)) {
      throw new ForbiddenException({
        message: 'Not allowed',
        errors: ['Only a super administrator can change a super administrator'],
      });
    }
  }

  /**
   * Replaces the customer's roles; applies on their next request. Every
   * customer keeps `Registered`, and administrators cannot take away their
   * own permission to manage customers. Nor can two of them take it from each
   * other at once: the store always keeps one active customer who may manage
   * customers.
   * @throws BadRequestException when the roles break a rule.
   * @throws ConflictException when it would leave no one to manage
   *   customers, or the customer was deleted.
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
    if (errors.length) throw changeRefused(...errors);
    await this.assertMayManage(customerId, actingCustomerId);
    // Super administrators are made on the server, but editing the other roles
    // of one must not take that away.
    const current = await this.customers.findByCustomerId(customerId);
    const keep = rolesOf(current ?? {}).includes(
      CustomerRole.SuperAdministrators,
    )
      ? [CustomerRole.SuperAdministrators]
      : [];
    return this.updateAccount(customerId, {
      roles: [...new Set([...roles, ...keep])],
    });
  }

  /**
   * Activates or deactivates an account. A deactivated customer cannot sign
   * in, and their tokens are rejected at once. Administrators cannot
   * deactivate themselves, nor the last other one who may manage customers.
   * @throws BadRequestException when deactivating one's own account.
   * @throws ConflictException when it would leave no one to manage
   *   customers, or the customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  async setActive(
    customerId: number,
    active: boolean,
    actingCustomerId: number,
  ): Promise<AdminCustomerDto> {
    if (!active && customerId === actingCustomerId) {
      throw changeRefused('You cannot deactivate your own account');
    }
    await this.assertMayManage(customerId, actingCustomerId);
    const customer = await this.updateAccount(customerId, { active });
    if (!active) await this.devices.signedOutEverywhere(customerId);
    return customer;
  }

  /**
   * Lifts a sign-in lockout after too many wrong passwords, and clears the
   * count of wrong passwords.
   * @throws ConflictException when the customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  unlock(customerId: number): Promise<AdminCustomerDto> {
    return this.updateAccount(customerId, {
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
  }

  /**
   * Sets a new password, signs the customer out everywhere and lifts any
   * sign-in lockout. Your own password changes from your account, with the
   * current one.
   * @throws BadRequestException for one's own account.
   * @throws ConflictException when the customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  async setPassword(
    customerId: number,
    password: string,
    actingCustomerId: number,
    now: Date = new Date(),
  ): Promise<AdminCustomerDto> {
    if (customerId === actingCustomerId) {
      throw changeRefused(
        'Change your own password from your account, with your current password',
      );
    }
    await this.assertMayManage(customerId, actingCustomerId);
    await findLiveCustomer(this.customers, customerId);
    const passwordHash = await this.passwords.hash(password);
    const version = await this.customers.setPassword(
      customerId,
      passwordHash,
      now,
    );
    if (version === null) return missingOrDeleted(this.customers, customerId);
    await this.devices.signedOutEverywhere(customerId);
    return this.get(customerId, now);
  }

  /**
   * Emails the customer a link to set a new password, as the storefront's
   * "forgot password" does; a link sent before stops working. At most one
   * link per `PASSWORD_RECOVERY_COOLDOWN_MS`, whoever asked for it.
   * @returns the address the link went to.
   * @throws ConflictException when the customer was deleted, is inactive or
   *   has no email.
   * @throws NotFoundException when there is no such customer.
   * @throws RetryLaterException (429) when a link was sent lately.
   * @throws ServiceUnavailableException when email is not set up.
   */
  async sendPasswordRecovery(
    customerId: number,
    now: Date = new Date(),
  ): Promise<string> {
    const customer = await findLiveCustomer(this.customers, customerId);
    if (customer.active === false) {
      throw recoveryRefused(
        `Customer ${customerId} is deactivated; activate them first, so they can use the link`,
      );
    }
    if (!customer.email) {
      throw recoveryRefused(
        `Customer ${customerId} has no email; add one first`,
      );
    }
    if (!this.recovery.available) {
      throw new ServiceUnavailableException({
        message: RECOVERY_UNAVAILABLE_MESSAGE,
        errors: ['Email is not configured, or WEBSITE_URL is not set'],
      });
    }
    if (!(await this.recovery.sendRecoveryLink({ customerId }, now))) {
      // Sent lately, by the customer or another administrator.
      const requestedAt = customer.passwordRecoveryRequestedAt?.getTime();
      const waitMs =
        (requestedAt ?? now.getTime()) +
        PASSWORD_RECOVERY_COOLDOWN_MS -
        now.getTime();
      throw new RetryLaterException(
        RECOVERY_SENT_LATELY_MESSAGE,
        Math.max(waitMs, 0) / 1000,
        ['Wait a few minutes before sending another link'],
      );
    }
    return customer.email;
  }

  private async updateAccount(
    customerId: number,
    change: CustomerAccountChange,
  ): Promise<AdminCustomerDto> {
    const customer = removesAdmin(change)
      ? await this.keepingAnAdmin(customerId, (session) =>
          this.customers.updateAccount(customerId, change, session),
        )
      : await this.customers.updateAccount(customerId, change);
    if (!customer) return missingOrDeleted(this.customers, customerId);
    return toAdminCustomerDto(customer, new Date());
  }

  /**
   * Makes a change that may leave the customer unable to manage customers,
   * only while another active customer can. The roster write comes first,
   * so of two such changes at once, PostgreSQL makes the second wait for the
   * first to commit, and it counts what the first left.
   */
  private keepingAnAdmin(
    customerId: number,
    change: (
      session: Parameters<CustomerRepository['lockAdminRoster']>[0],
    ) => Promise<Customer | null>,
  ): Promise<Customer | null> {
    return this.transactions.run(async (session) => {
      await this.customers.lockAdminRoster(session);
      const others = await this.customers.countOtherActiveAdmins(
        customerId,
        session,
      );
      if (others === 0) {
        throw new ConflictException({
          message: CUSTOMER_CHANGE_REFUSED_MESSAGE,
          errors: [LAST_ADMIN_ERROR],
        });
      }
      return change(session);
    });
  }

  /** Every broken rule of the profile, with the admin API's field names. */
  private async profileErrors(
    profile: CustomerProfile,
    now: Date,
  ): Promise<string[]> {
    const choices = await this.directory.addressChoices(profile.districtId);
    return validateCustomerProfile(
      profile,
      choices,
      now,
      undefined,
      ADMIN_FIELDS,
    );
  }

  private async assertContactAvailable(
    profile: CustomerProfile,
    exceptCustomerId?: number,
  ): Promise<void> {
    const taken = await this.customers.findTakenContactField(
      profile,
      exceptCustomerId,
    );
    if (taken) throw contactTaken(taken);
  }

  /** Maps a unique-index violation (a race the pre-check missed) to a 409. */
  private async withConflictHandling<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof DuplicateCustomerContactError) {
        throw contactTaken(error.field);
      }
      throw error;
    }
  }

  /** Best effort: the account is deleted; leftover lines only take space. */
  private async discardCarts(customerId: number): Promise<void> {
    try {
      await this.carts.discard(cartOwner({ customerId }, undefined));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Could not empty the cart of deleted customer ${customerId}: ${redactCredentials(reason)}`,
      );
    }
  }
}

const customerQuery = (
  query: AdminCustomerFilterQueryDto,
): AdminCustomerQuery => ({
  text: query.q || undefined,
  role: query.role,
  active: query.active === undefined ? undefined : query.active === 'true',
  deleted: query.deleted === 'true',
});

/** Whether the change can take away the customer's right to manage customers. */
const removesAdmin = (change: CustomerAccountChange): boolean =>
  change.active === false ||
  (change.roles !== undefined &&
    !hasPermission(change.roles, Permission.ManageCustomers));

const contactTaken = (field: CustomerContactField): ConflictException =>
  new ConflictException({
    message: `${field === 'email' ? 'Email' : 'Phone'} is already registered`,
    errors: [`${field} is already registered to another customer`],
  });

const recoveryRefused = (error: string): ConflictException =>
  new ConflictException({
    message: CUSTOMER_CHANGE_REFUSED_MESSAGE,
    errors: [error],
  });
