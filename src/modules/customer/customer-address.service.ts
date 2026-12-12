import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  DEFAULT_SUCCESS_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
} from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { AddressModelService } from '../directory/address-model.service.js';
import { DirectoryService } from '../directory/directory.service.js';
import type { AddressSettings } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  addressValues,
  defaultAddressIdOf,
  toAddressDraft,
} from './customer-address.mapper.js';
import { checkCustomerAddress } from './customer-address.validator.js';
import {
  CustomerSessionService,
  INVALID_TOKEN_MESSAGE,
} from './customer-session.service.js';
import { CustomerRepository } from './customer.repository.js';
import type {
  CustomerAddressFormDto,
  CustomerAddressListResponseDto,
  CustomerAddressRequestDto,
  CustomerAddressResponseDto,
} from './dto/customer-address.dto.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from './schemas/customer-address.schema.js';
import type { Customer } from './schemas/customer.schema.js';

export const ADDRESS_ADDED_MESSAGE = 'The address has been added';
export const ADDRESS_UPDATED_MESSAGE = 'The address has been updated';
export const ADDRESS_DELETED_MESSAGE = 'The address has been deleted';
export const ADDRESS_NOT_FOUND_MESSAGE = 'Address not found';
export const ADDRESS_BOOK_FULL_MESSAGE = 'Your address book is full';

/** The signed-in customer's address book, as nopCommerce's customer addresses. */
@Injectable()
export class CustomerAddressService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly sessions: CustomerSessionService,
    private readonly directory: DirectoryService,
    private readonly models: AddressModelService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Every saved address, oldest first.
   * @throws UnauthorizedException when the token no longer matches an account.
   */
  async list(
    session: CustomerTokenClaims,
  ): Promise<CustomerAddressListResponseDto> {
    const customer = await this.sessions.load(session);
    return this.listResponse(customer, DEFAULT_SUCCESS_MESSAGE);
  }

  /**
   * One saved address.
   * @throws NotFoundException when the customer has no such address.
   */
  async get(
    session: CustomerTokenClaims,
    addressId: number,
  ): Promise<CustomerAddressResponseDto> {
    const customer = await this.sessions.load(session);
    const address = findAddress(customer.addresses, addressId);
    return this.addressResponse(customer, address, DEFAULT_SUCCESS_MESSAGE);
  }

  /**
   * Saves a new address and returns it with its id.
   * @throws BadRequestException when the address breaks a rule or the
   * address book is full.
   */
  async add(
    session: CustomerTokenClaims,
    request: CustomerAddressRequestDto,
    now: Date = new Date(),
  ): Promise<CustomerAddressResponseDto> {
    const customer = await this.sessions.load(session);
    const settings = await this.settings.getAddressSettings();
    const max = settings.addressMaxPerCustomer;
    if ((customer.addresses?.length ?? 0) >= max) throw addressBookFull(max);
    const input = await this.validAddress(request.Data, settings);
    const makeDefault = request.Data.IsDefaultAddress === true;
    const address = await this.customers.addAddress(
      customer.customerId,
      input,
      max,
      now,
      makeDefault,
    );
    // Filled up by another request since it was read.
    if (!address) throw addressBookFull(max);
    return this.addressResponse(
      {
        addresses: [...(customer.addresses ?? []), address],
        defaultAddressId: makeDefault
          ? address.addressId
          : customer.defaultAddressId,
      },
      address,
      ADDRESS_ADDED_MESSAGE,
    );
  }

  /**
   * Replaces a saved address and returns it.
   * @throws NotFoundException when the customer has no such address.
   * @throws BadRequestException when the address breaks a rule.
   */
  async update(
    session: CustomerTokenClaims,
    addressId: number,
    request: CustomerAddressRequestDto,
  ): Promise<CustomerAddressResponseDto> {
    const customer = await this.sessions.load(session);
    findAddress(customer.addresses, addressId);
    const input = await this.validAddress(
      request.Data,
      await this.settings.getAddressSettings(),
    );
    const makeDefault = request.Data.IsDefaultAddress === true;
    const address = await this.customers.updateAddress(
      customer.customerId,
      addressId,
      input,
      makeDefault,
    );
    // Deleted by another request since it was read.
    if (!address) throw addressNotFound(addressId);
    return this.addressResponse(
      {
        addresses: customer.addresses,
        defaultAddressId: makeDefault ? addressId : customer.defaultAddressId,
      },
      address,
      ADDRESS_UPDATED_MESSAGE,
    );
  }

  /**
   * Deletes a saved address and returns the rest of the address book.
   * Orders keep their own copy of the address.
   * @throws NotFoundException when the customer has no such address.
   */
  async remove(
    session: CustomerTokenClaims,
    addressId: number,
  ): Promise<CustomerAddressListResponseDto> {
    const { customerId } = await this.sessions.load(session);
    if (!(await this.customers.deleteAddress(customerId, addressId))) {
      throw addressNotFound(addressId);
    }
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    return this.listResponse(customer, ADDRESS_DELETED_MESSAGE);
  }

  /** The normalized address, or a 400 listing every broken rule. */
  private async validAddress(
    form: CustomerAddressFormDto,
    settings: AddressSettings,
  ): Promise<CustomerAddressInput> {
    const draft = toAddressDraft(form);
    const choices = await this.directory.addressChoices(draft.districtId);
    const check = checkCustomerAddress(draft, choices, settings);
    if (!check.valid) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: check.errors,
      });
    }
    return check.address;
  }

  private async addressResponse(
    book: Pick<Customer, 'addresses' | 'defaultAddressId'>,
    address: CustomerAddress,
    message: string,
  ): Promise<CustomerAddressResponseDto> {
    const defaultId = defaultAddressIdOf(book);
    const [model] = await this.models.models([modelValues(address, defaultId)]);
    return { Data: model, Message: message, ErrorList: [''] };
  }

  private async listResponse(
    customer: Pick<Customer, 'addresses' | 'defaultAddressId'>,
    message: string,
  ): Promise<CustomerAddressListResponseDto> {
    const settings = await this.settings.getAddressSettings();
    const defaultId = defaultAddressIdOf(customer);
    const addresses = await this.models.models(
      (customer.addresses ?? []).map((a) => modelValues(a, defaultId)),
      settings,
    );
    return {
      Data: {
        Addresses: addresses,
        MaxAddresses: settings.addressMaxPerCustomer,
      },
      Message: message,
      ErrorList: [''],
    };
  }
}

const modelValues = (address: CustomerAddress, defaultId: number | null) => ({
  id: address.addressId,
  isDefault: address.addressId === defaultId,
  values: addressValues(address),
});

/** @throws NotFoundException when there is no address with this id. */
function findAddress(
  addresses: CustomerAddress[] | undefined,
  addressId: number,
): CustomerAddress {
  const address = addresses?.find((a) => a.addressId === addressId);
  if (!address) throw addressNotFound(addressId);
  return address;
}

const addressNotFound = (addressId: number): NotFoundException =>
  new NotFoundException({
    message: ADDRESS_NOT_FOUND_MESSAGE,
    errors: [`There is no address ${addressId} in your address book`],
  });

const addressBookFull = (max: number): BadRequestException =>
  new BadRequestException({
    message: ADDRESS_BOOK_FULL_MESSAGE,
    errors: [
      `You can keep at most ${max} addresses. Delete one to add another.`,
    ],
  });
