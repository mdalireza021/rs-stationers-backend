import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DirectoryService } from '../directory/directory.service.js';
import {
  adminValidationFailed,
  customerNotFound,
  findLiveCustomer,
} from './customer-admin.errors.js';
import { toAdminCustomerAddressDto } from './customer-admin.mapper.js';
import { normalizeAddress } from './customer-address.mapper.js';
import { checkCustomerAddress } from './customer-address.validator.js';
import { ADMIN_FIELDS } from './customer-profile.validator.js';
import { MAX_CUSTOMER_ADDRESSES } from './customer.constants.js';
import { CustomerRepository } from './customer.repository.js';
import type { AdminCustomerAddressFormDto } from './dto/admin/admin-customer-form.dto.js';
import type { AdminCustomerAddressDto } from './dto/admin/admin-customer.dto.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from './schemas/customer-address.schema.js';

export const ADDRESS_BOOK_FULL_MESSAGE = 'The address book is full';

/**
 * A customer's address book for administrators, as nopCommerce's customer
 * addresses tab. The same rules as the customer's own address book: at most
 * `MAX_CUSTOMER_ADDRESSES`, in published districts and cities. Orders keep
 * their own copy of an address, so changing one changes no order.
 */
@Injectable()
export class CustomerAddressAdminService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly directory: DirectoryService,
  ) {}

  /**
   * Every saved address, oldest first; none once the customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  async list(customerId: number): Promise<AdminCustomerAddressDto[]> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw customerNotFound(customerId);
    return (customer.addresses ?? []).map(toAdminCustomerAddressDto);
  }

  /** @throws NotFoundException when there is no such customer or address. */
  async get(
    customerId: number,
    addressId: number,
  ): Promise<AdminCustomerAddressDto> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw customerNotFound(customerId);
    return toAdminCustomerAddressDto(
      findAddress(customer.addresses, customerId, addressId),
    );
  }

  /**
   * Saves a new address and returns it with its id.
   * @throws BadRequestException when the address breaks a rule.
   * @throws ConflictException when the address book is full, or the
   *   customer was deleted.
   * @throws NotFoundException when there is no such customer.
   */
  async add(
    customerId: number,
    form: AdminCustomerAddressFormDto,
    now: Date = new Date(),
  ): Promise<AdminCustomerAddressDto> {
    const customer = await findLiveCustomer(this.customers, customerId);
    if ((customer.addresses?.length ?? 0) >= MAX_CUSTOMER_ADDRESSES) {
      throw addressBookFull(customerId);
    }
    const input = await this.validAddress(form);
    const address = await this.customers.addAddress(
      customerId,
      input,
      MAX_CUSTOMER_ADDRESSES,
      now,
    );
    if (!address) {
      // Deleted, or filled up by another request, since it was read.
      await findLiveCustomer(this.customers, customerId);
      throw addressBookFull(customerId);
    }
    return toAdminCustomerAddressDto(address);
  }

  /**
   * Replaces a saved address and returns it.
   * @throws BadRequestException when the address breaks a rule.
   * @throws ConflictException when the customer was deleted.
   * @throws NotFoundException when there is no such customer or address.
   */
  async update(
    customerId: number,
    addressId: number,
    form: AdminCustomerAddressFormDto,
  ): Promise<AdminCustomerAddressDto> {
    const customer = await findLiveCustomer(this.customers, customerId);
    findAddress(customer.addresses, customerId, addressId);
    const input = await this.validAddress(form);
    const address = await this.customers.updateAddress(
      customerId,
      addressId,
      input,
    );
    if (!address) {
      // Deleted, or the address removed, since it was read.
      await findLiveCustomer(this.customers, customerId);
      throw addressNotFound(customerId, addressId);
    }
    return toAdminCustomerAddressDto(address);
  }

  /**
   * @throws ConflictException when the customer was deleted.
   * @throws NotFoundException when there is no such customer or address.
   */
  async remove(customerId: number, addressId: number): Promise<void> {
    if (!(await this.customers.deleteAddress(customerId, addressId))) {
      await findLiveCustomer(this.customers, customerId);
      throw addressNotFound(customerId, addressId);
    }
  }

  /** The normalized address, or a 400 listing every broken rule. */
  private async validAddress(
    form: AdminCustomerAddressFormDto,
  ): Promise<CustomerAddressInput> {
    const draft = normalizeAddress(form);
    const choices = await this.directory.addressChoices(draft.districtId);
    const check = checkCustomerAddress(draft, choices, ADMIN_FIELDS);
    if (!check.valid) throw adminValidationFailed(check.errors);
    return check.address;
  }
}

function findAddress(
  addresses: CustomerAddress[] | undefined,
  customerId: number,
  addressId: number,
): CustomerAddress {
  const address = addresses?.find((a) => a.addressId === addressId);
  if (!address) throw addressNotFound(customerId, addressId);
  return address;
}

const addressNotFound = (
  customerId: number,
  addressId: number,
): NotFoundException =>
  new NotFoundException({
    message: 'Address not found',
    errors: [`Customer ${customerId} has no address ${addressId}`],
  });

const addressBookFull = (customerId: number): ConflictException =>
  new ConflictException({
    message: ADDRESS_BOOK_FULL_MESSAGE,
    errors: [
      `Customer ${customerId} keeps ${MAX_CUSTOMER_ADDRESSES} addresses, the most allowed; delete one first`,
    ],
  });
