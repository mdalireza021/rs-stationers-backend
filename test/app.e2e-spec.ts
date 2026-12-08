import { createHash, randomUUID } from 'node:crypto';
import { Body, Controller, Get, Global, Module, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { OpenAPIObject } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsNotEmpty, IsString } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  Client,
  SkipDeviceId,
} from '../src/common/decorators/client-headers.decorators.js';
import type { ClientInfo } from '../src/common/interfaces/client-info.interface.js';
import type { AuthenticatedCustomer } from '../src/modules/auth/interfaces/authenticated-customer.interface.js';
import { configureApp } from '../src/app.setup.js';
import { DatabaseModule } from '../src/database/database.module.js';
import { RevokedToken } from '../src/modules/auth/schemas/revoked-token.schema.js';
import {
  CustomerRepository,
  DuplicateCustomerContactError,
  LOGIN_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from '../src/modules/customer/customer.repository.js';
import type {
  AdminCustomerQuery,
  CustomerAccountChange,
  CustomerContactField,
  CustomerKey,
  CustomerWithPassword,
  CustomerContact,
  LoginAttempt,
  NewCustomerAccount,
  PasswordRecoveryCustomer,
} from '../src/modules/customer/customer.repository.js';
import type { CustomerProfile } from '../src/modules/customer/interfaces/customer-profile.interface.js';
import type {
  CustomerAddress,
  CustomerAddressInput,
} from '../src/modules/customer/schemas/customer-address.schema.js';
import { Counter } from '../src/database/schemas/counter.schema.js';
import { Customer } from '../src/modules/customer/schemas/customer.schema.js';
import {
  DirectoryRepository,
  type DistrictQuery,
  DuplicatePlaceNameError,
  type PlaceInput,
} from '../src/modules/directory/directory.repository.js';
import { City } from '../src/modules/directory/schemas/city.schema.js';
import { District } from '../src/modules/directory/schemas/district.schema.js';
import {
  type SettingValues,
  StoreSettingsRecord,
} from '../src/modules/settings/schemas/store-settings.schema.js';
import { SettingsRepository } from '../src/modules/settings/settings.repository.js';
import { DEFAULT_STORE_SETTINGS } from '../src/modules/settings/store-settings.js';
import type { Page, PageRequest } from '../src/common/paging.js';
import { skipOf } from '../src/common/paging.js';
import { attributeValueKey } from '../src/modules/catalog/attribute-key.js';
import {
  type CatalogFilterOptions,
  type CatalogFilters,
  type CatalogScope,
  ProductSorting,
} from '../src/modules/catalog/catalog-query.js';
import { DuplicateSeNameError } from '../src/modules/catalog/catalog.errors.js';
import {
  type CategoryInput,
  CategoryRepository,
} from '../src/modules/catalog/category.repository.js';
import {
  type ManufacturerInput,
  ManufacturerRepository,
} from '../src/modules/catalog/manufacturer.repository.js';
import {
  type ProductReplacement,
  withStoredValues,
} from '../src/modules/catalog/product-replacement.js';
import {
  type AdminProductQuery,
  type ProductInput,
  ProductRepository,
} from '../src/modules/catalog/product.repository.js';
import { Category } from '../src/modules/catalog/schemas/category.schema.js';
import { Manufacturer } from '../src/modules/catalog/schemas/manufacturer.schema.js';
import { Product } from '../src/modules/catalog/schemas/product.schema.js';
import { seNameFamily } from '../src/modules/catalog/se-name.js';
import type { CartOwner } from '../src/modules/shopping-cart/cart-owner.js';
import { ShoppingCartItem } from '../src/modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import {
  type CartLineInput,
  CartLineLimitError,
  type CartOwnerList,
  type CartOwnerQuery,
  type DatedCartLine,
  MAX_OWNER_LINES,
  ShoppingCartRepository,
  type StoredCartLine,
} from '../src/modules/shopping-cart/shopping-cart.repository.js';
import { DatabaseInfoReader } from '../src/modules/maintenance/database-info.reader.js';
import { ShoppingCartType } from '../src/modules/shopping-cart/shopping-cart-type.js';
import type { ClientSession } from 'mongoose';
import { TransactionRunner } from '../src/database/transaction-runner.js';
import {
  type AdminOrderQuery,
  DuplicateOrderError,
  MAX_ORDER_NOTES,
  type OrderEditFields,
  type OrderInput,
  OrderRepository,
} from '../src/modules/order/order.repository.js';
import {
  editability,
  type OrderChange,
  type OrderState,
} from '../src/modules/order/order-state.js';
import { stateOf } from '../src/modules/order/order.mapper.js';
import {
  Order,
  type OrderNote,
} from '../src/modules/order/schemas/order.schema.js';
import {
  CartStateRepository,
  CouponCodeAdded,
} from '../src/modules/discount/cart-state.repository.js';
import {
  DiscountLimitation,
  DiscountType,
} from '../src/modules/discount/discount-type.js';
import { DiscountUsageRepository } from '../src/modules/discount/discount-usage.repository.js';
import {
  type DiscountInput,
  type DiscountQuery,
  DiscountRepository,
  DuplicateCouponCodeError,
} from '../src/modules/discount/discount.repository.js';
import { CartState } from '../src/modules/discount/schemas/cart-state.schema.js';
import { DiscountUsage } from '../src/modules/discount/schemas/discount-usage.schema.js';
import { Discount } from '../src/modules/discount/schemas/discount.schema.js';
import { ShippingMethod } from '../src/modules/shipping/schemas/shipping-method.schema.js';
import { ShippingRate } from '../src/modules/shipping/schemas/shipping-rate.schema.js';
import {
  ShippingMethodRepository,
  type ShippingMethodInput,
} from '../src/modules/shipping/shipping-method.repository.js';
import {
  DuplicateShippingRateError,
  ShippingRateRepository,
  type ShippingRateInput,
  type ShippingRateQuery,
} from '../src/modules/shipping/shipping-rate.repository.js';
import {
  bata,
  categories,
  eraser,
  matador,
  notebook,
  sneaker,
} from './fixtures/catalog.fixtures.js';
import { discountOf, welcomeCoupon } from './fixtures/discount.fixtures.js';
import { TestBackgroundWork } from './fixtures/background-work.fixtures.js';
import { FakeReportRepository } from './fixtures/fakes/report.repository.fake.js';
import { InMemoryTopicRepository } from './fixtures/fakes/topic.repository.fake.js';
import { InMemoryHomeSliderRepository } from './fixtures/fakes/home-slider.repository.fake.js';
import { HomeSlider } from '../src/modules/home/schemas/home-slider.schema.js';
import { HomeSliderRepository } from '../src/modules/home/home-slider.repository.js';
import { InMemoryMessageTemplateRepository } from './fixtures/fakes/message-template.repository.fake.js';
import { MessageTemplateRecord } from '../src/modules/email/schemas/message-template.schema.js';
import { MobileDeviceRepository } from '../src/modules/mobile-api/mobile-device.repository.js';
import { FirebaseServiceAccountRecord } from '../src/modules/mobile-api/schemas/firebase-service-account.schema.js';
import { MobileDevice } from '../src/modules/mobile-api/schemas/mobile-device.schema.js';
import { MessageTemplateRepository } from '../src/modules/email/message-template.repository.js';
import { Topic } from '../src/modules/topic/schemas/topic.schema.js';
import { TopicRepository } from '../src/modules/topic/topic.repository.js';
import { TopicAdminService } from '../src/modules/topic/topic-admin.service.js';
import { placedOrder } from './fixtures/order.fixtures.js';
import { ReportRepository } from '../src/modules/report/report.repository.js';
import { MongoThrottlerStorage } from '../src/modules/rate-limit/mongo-throttler.storage.js';
import {
  nextRateLimitWindow,
  type RateLimitWindow,
  type ThrottlerRecord,
  toThrottlerRecord,
} from '../src/modules/rate-limit/rate-limit-window.js';
import { RateLimit } from '../src/modules/rate-limit/schemas/rate-limit.schema.js';
import {
  type IdSequenceName,
  IdSequenceService,
} from '../src/database/id-sequence.service.js';
import { BackgroundWork } from '../src/modules/email/background-work.js';
import { statusOf } from '../src/modules/email/email-admin.service.js';
import {
  EmailSender,
  type OutgoingEmail,
} from '../src/modules/email/email-sender.js';
import {
  type ClaimedEmail,
  type QueuedEmailInput,
  type QueuedEmailQuery,
  QueuedEmailRepository,
  type QueuedEmailSummary,
} from '../src/modules/email/queued-email.repository.js';
import { QueuedEmail } from '../src/modules/email/schemas/queued-email.schema.js';
import {
  type ActivityLogInput,
  type ActivityLogQuery,
  ActivityLogRepository,
} from '../src/modules/activity-log/activity-log.repository.js';
import { ActivityLog } from '../src/modules/activity-log/schemas/activity-log.schema.js';
import { PictureStorage } from '../src/modules/pictures/picture-storage.js';
import type { PictureType } from '../src/modules/pictures/picture-type.js';

/**
 * The HTTP layer is tested against AppModule with the MongoDB connection
 * replaced by a stub, so no database is needed to run this suite.
 */
const connection = {
  readyState: 1,
  db: { command: vi.fn() },
};

@Global()
@Module({
  providers: [{ provide: getConnectionToken(), useValue: connection }],
  exports: [getConnectionToken()],
})
class FakeDatabaseModule {}

class CreateSampleDto {
  @IsString()
  @IsNotEmpty()
  name: string;
}

@Controller('admin/e2e-sample')
class SampleController {
  @Post()
  @Public()
  @SkipDeviceId()
  create(@Body() dto: CreateSampleDto): CreateSampleDto {
    return dto;
  }

  @Get('boom')
  @Public()
  @SkipDeviceId()
  boom(): never {
    throw new Error('database password is hunter2');
  }

  /** Default route: deviceId and a valid Token are both required. */
  @Get('me')
  @Can.Anyone()
  me(
    @CurrentUser() customer: AuthenticatedCustomer,
    @Client() client: ClientInfo,
  ): { customer: AuthenticatedCustomer; client: ClientInfo } {
    return { customer, client };
  }
}

@Module({ controllers: [SampleController] })
class SampleModule {}

const NO_RECOVERY = {
  passwordRecoveryTokenHash: null,
  passwordRecoveryExpiresAt: null,
};

const recoveryCustomer = ({
  customerId,
  email,
  firstName,
  lastName,
}: Customer): PasswordRecoveryCustomer => ({
  customerId,
  email,
  firstName,
  lastName,
});

/** Stands in for MongoDB: same behaviour as CustomerRepository, kept in memory. */
class InMemoryCustomerRepository implements Pick<
  CustomerRepository,
  | 'create'
  | 'reserveLoginAttempt'
  | 'resetFailedLogins'
  | 'findByCustomerId'
  | 'updateProfile'
  | 'findTakenContactField'
  | 'setPassword'
  | 'addAddress'
  | 'updateAddress'
  | 'deleteAddress'
  | 'findAdminPage'
  | 'findAdminExport'
  | 'updateAccount'
  | 'lockAdminRoster'
  | 'countOtherActiveAdmins'
  | 'startPasswordRecovery'
  | 'findByPasswordRecoveryToken'
  | 'completePasswordRecovery'
  | 'countUsingPlace'
  | 'softDelete'
  | 'findContacts'
> {
  private customers = new Map<number, CustomerWithPassword>();
  private lastId = 0;

  clear(): void {
    this.customers.clear();
    this.lastId = 0;
  }

  countUsingPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    const [[field, id]] = Object.entries(place) as [
      'districtId' | 'cityId',
      number,
    ][];
    return Promise.resolve(
      [...this.customers.values()].filter(
        (c) =>
          c[field] === id ||
          (c.addresses ?? []).some((address) => address[field] === id),
      ).length,
    );
  }

  /** Test helper: pretends the account was created at another time. */
  setCreatedAt(customerId: number, createdAt: Date): void {
    const customer = this.customers.get(customerId);
    if (customer) customer.createdAt = createdAt;
  }

  /** Test helper: replaces the customer's roles, as `npm run admin:grant` adds one. */
  setRoles(customerId: number, roles: string[]): void {
    const customer = this.customers.get(customerId);
    if (customer) customer.roles = roles;
  }

  create(
    profile: CustomerProfile,
    passwordHash: string | null,
    account: NewCustomerAccount = {},
  ): Promise<Customer> {
    const now = new Date();
    const taken = (['email', 'phone'] as const).find(
      (field) =>
        !!profile[field] &&
        [...this.customers.values()].some((c) => c[field] === profile[field]),
    );
    if (taken) return Promise.reject(new DuplicateCustomerContactError(taken));
    const customerId = ++this.lastId;
    this.customers.set(customerId, {
      ...profile,
      customerId,
      passwordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
      roles: account.roles ?? ['Registered'],
      active: account.active ?? true,
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
    return this.findByCustomerId(customerId) as Promise<Customer>;
  }

  findContacts(customerIds: readonly number[]): Promise<CustomerContact[]> {
    return Promise.resolve(
      [...this.customers.values()]
        .filter((c) => customerIds.includes(c.customerId))
        .map(({ customerId, email, firstName, lastName, deleted }) => ({
          customerId,
          email,
          firstName,
          lastName,
          deleted,
          deletedEmail: null,
        })),
    );
  }

  /** The customer, unless missing or deleted: only those can change. */
  private live(customerId: number): CustomerWithPassword | undefined {
    const customer = this.customers.get(customerId);
    return customer && !customer.deleted ? customer : undefined;
  }

  softDelete(customerId: number, now: Date): Promise<Customer | null> {
    const customer = this.live(customerId);
    if (!customer) return Promise.resolve(null);
    Object.assign(customer, {
      deleted: true,
      deletedAt: now,
      deletedEmail: customer.email,
      deletedPhone: customer.phone,
      email: null,
      phone: null,
      passwordHash: null,
      ...NO_RECOVERY,
      passwordRecoveryRequestedAt: null,
      addresses: [],
      active: false,
      tokenVersion: (customer.tokenVersion ?? 0) + 1,
      updatedAt: now,
    });
    return this.findByCustomerId(customerId);
  }

  reserveLoginAttempt(key: CustomerKey, now: Date): Promise<LoginAttempt> {
    const customer = [...this.customers.values()].find((c) =>
      'email' in key ? c.email === key.email : c.customerId === key.customerId,
    );
    if (!customer) return Promise.resolve({ status: 'unknown' });
    if (customer.lockedUntil && customer.lockedUntil > now) {
      return Promise.resolve({
        status: 'locked',
        lockedUntil: customer.lockedUntil,
      });
    }
    if (customer.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS - 1) {
      customer.failedLoginAttempts = 0;
      customer.lockedUntil = new Date(now.getTime() + LOGIN_LOCKOUT_MS);
    } else {
      customer.failedLoginAttempts += 1;
      customer.lockedUntil = null;
    }
    return Promise.resolve({
      status: 'reserved',
      customer: structuredClone(customer),
    });
  }

  resetFailedLogins(customerId: number): Promise<void> {
    const customer = this.customers.get(customerId);
    if (customer) {
      customer.failedLoginAttempts = 0;
      customer.lockedUntil = null;
    }
    return Promise.resolve();
  }

  findByCustomerId(customerId: number): Promise<Customer | null> {
    const customer = this.customers.get(customerId);
    if (!customer) return Promise.resolve(null);
    const copy: Customer = structuredClone(customer);
    delete copy.passwordHash;
    return Promise.resolve(copy);
  }

  updateProfile(
    customerId: number,
    profile: CustomerProfile,
    { emailChanged }: { emailChanged: boolean },
  ): Promise<Customer | null> {
    const customer = this.live(customerId);
    if (!customer) return Promise.resolve(null);
    this.customers.set(customerId, {
      ...customer,
      ...(emailChanged
        ? { ...NO_RECOVERY, failedLoginAttempts: 0, lockedUntil: null }
        : {}),
      ...profile,
      updatedAt: new Date(),
    });
    return this.findByCustomerId(customerId);
  }

  findTakenContactField(
    profile: Pick<CustomerProfile, CustomerContactField>,
    exceptCustomerId?: number,
  ): Promise<CustomerContactField | null> {
    for (const field of ['email', 'phone'] as const) {
      const value = profile[field];
      const taken =
        !!value &&
        [...this.customers.values()].some(
          (c) => c[field] === value && c.customerId !== exceptCustomerId,
        );
      if (taken) return Promise.resolve(field);
    }
    return Promise.resolve(null);
  }

  setPassword(
    customerId: number,
    passwordHash: string,
    changedAt: Date,
  ): Promise<number | null> {
    const customer = this.live(customerId);
    if (!customer) return Promise.resolve(null);
    Object.assign(customer, {
      passwordHash,
      passwordChangedAt: changedAt,
      failedLoginAttempts: 0,
      lockedUntil: null,
      tokenVersion: (customer.tokenVersion ?? 0) + 1,
      ...NO_RECOVERY,
    });
    return Promise.resolve(customer.tokenVersion!);
  }

  startPasswordRecovery(
    key: CustomerKey,
    tokenHash: string,
    expiresAt: Date,
    now: Date,
    cooldownMs: number,
  ): Promise<PasswordRecoveryCustomer | null> {
    const customer = [...this.customers.values()].find(
      (c) =>
        ('email' in key
          ? !!key.email && c.email === key.email
          : c.customerId === key.customerId) &&
        c.active !== false &&
        (!c.passwordRecoveryRequestedAt ||
          c.passwordRecoveryRequestedAt.getTime() <=
            now.getTime() - cooldownMs),
    );
    if (!customer) return Promise.resolve(null);
    Object.assign(customer, {
      passwordRecoveryTokenHash: tokenHash,
      passwordRecoveryExpiresAt: expiresAt,
      passwordRecoveryRequestedAt: now,
    });
    return Promise.resolve(recoveryCustomer(customer));
  }

  findByPasswordRecoveryToken(
    tokenHash: string,
    now: Date,
  ): Promise<PasswordRecoveryCustomer | null> {
    const customer = this.withRecoveryToken(tokenHash, now);
    return Promise.resolve(customer ? recoveryCustomer(customer) : null);
  }

  completePasswordRecovery(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<number | null> {
    const customer = this.withRecoveryToken(tokenHash, now);
    if (!customer) return Promise.resolve(null);
    Object.assign(customer, {
      passwordHash,
      passwordChangedAt: now,
      failedLoginAttempts: 0,
      lockedUntil: null,
      tokenVersion: (customer.tokenVersion ?? 0) + 1,
      ...NO_RECOVERY,
    });
    return Promise.resolve(customer.customerId);
  }

  /** Test helper: the account's stored recovery state. */
  recoveryOf(customerId: number) {
    const customer = this.customers.get(customerId);
    return {
      tokenHash: customer?.passwordRecoveryTokenHash ?? null,
      expiresAt: customer?.passwordRecoveryExpiresAt ?? null,
    };
  }

  private withRecoveryToken(
    tokenHash: string,
    now: Date,
  ): CustomerWithPassword | undefined {
    return [...this.customers.values()].find(
      (c) =>
        c.passwordRecoveryTokenHash === tokenHash &&
        !!c.passwordRecoveryExpiresAt &&
        c.passwordRecoveryExpiresAt > now &&
        c.active !== false,
    );
  }

  addAddress(
    customerId: number,
    input: CustomerAddressInput,
    maxAddresses: number,
    now: Date,
    makeDefault = false,
  ): Promise<CustomerAddress | null> {
    const customer = this.live(customerId);
    if (!customer || (customer.addresses?.length ?? 0) >= maxAddresses) {
      return Promise.resolve(null);
    }
    customer.lastAddressId = (customer.lastAddressId ?? 0) + 1;
    const address = {
      ...input,
      addressId: customer.lastAddressId,
      createdAt: now,
    };
    customer.addresses = [...(customer.addresses ?? []), address];
    if (makeDefault) customer.defaultAddressId = address.addressId;
    return Promise.resolve(structuredClone(address));
  }

  updateAddress(
    customerId: number,
    addressId: number,
    input: CustomerAddressInput,
    makeDefault = false,
  ): Promise<CustomerAddress | null> {
    const customer = this.live(customerId);
    const address = customer?.addresses?.find((a) => a.addressId === addressId);
    if (!customer || !address) return Promise.resolve(null);
    Object.assign(address, input);
    if (makeDefault) customer.defaultAddressId = addressId;
    return Promise.resolve(structuredClone(address));
  }

  deleteAddress(customerId: number, addressId: number): Promise<boolean> {
    const customer = this.live(customerId);
    const addresses = customer?.addresses ?? [];
    const rest = addresses.filter((a) => a.addressId !== addressId);
    if (!customer || rest.length === addresses.length) {
      return Promise.resolve(false);
    }
    customer.addresses = rest;
    return Promise.resolve(true);
  }

  findAdminPage(
    query: AdminCustomerQuery,
    page: PageRequest,
  ): Promise<Page<Customer>> {
    const text = query.text?.toLowerCase();
    const matches = [...this.customers.values()]
      .filter(
        (c) =>
          !text ||
          String(c.customerId) === text ||
          [c.email, c.firstName, c.lastName, c.phone].some((value) =>
            value?.toLowerCase().includes(text),
          ),
      )
      .filter((c) => query.role === undefined || c.roles?.includes(query.role))
      .filter(
        (c) =>
          query.active === undefined || (c.active !== false) === query.active,
      )
      .filter((c) => (c.deleted === true) === (query.deleted === true))
      .sort((a, b) => b.customerId - a.customerId);
    return Promise.all(
      matches
        .slice(skipOf(page), skipOf(page) + page.pageSize)
        .map((c) => this.findByCustomerId(c.customerId) as Promise<Customer>),
    ).then((items) => ({ items, totalCount: matches.length }));
  }

  /** The list's matches, as many as `limit`. */
  findAdminExport(query: AdminCustomerQuery, limit: number) {
    return this.findAdminPage(query, { pageNumber: 1, pageSize: limit }).then(
      (page) => page.items,
    );
  }

  /** Nothing to lock: the fake runs one request at a time. */
  lockAdminRoster(): Promise<void> {
    return Promise.resolve();
  }

  countOtherActiveAdmins(customerId: number): Promise<number> {
    return Promise.resolve(
      [...this.customers.values()].filter(
        (c) =>
          c.customerId !== customerId &&
          c.active !== false &&
          (c.roles ?? []).includes('Administrators'),
      ).length,
    );
  }

  updateAccount(
    customerId: number,
    change: CustomerAccountChange,
  ): Promise<Customer | null> {
    const customer = this.live(customerId);
    if (!customer) return Promise.resolve(null);
    Object.assign(customer, change, { updatedAt: new Date() });
    if (change.active === false) {
      customer.tokenVersion = (customer.tokenVersion ?? 0) + 1;
    }
    return this.findByCustomerId(customerId);
  }
}

/** Stands in for the `revoked_tokens` collection. */
const revokedTokenHashes = new Set<string>();
const revokedTokenModel = {
  updateOne: (filter: { tokenHash: string }) => ({
    exec: () => {
      revokedTokenHashes.add(filter.tokenHash);
      return Promise.resolve({});
    },
  }),
  exists: (filter: { tokenHash: string }) => ({
    exec: () =>
      Promise.resolve(
        revokedTokenHashes.has(filter.tokenHash)
          ? { _id: filter.tokenHash }
          : null,
      ),
  }),
};

const customerRepository = new InMemoryCustomerRepository();

/** A repository's public methods, so a fake can implement a class with private members. */
type PublicApi<T> = Pick<T, keyof T>;

/** A seName is unique among `items`, deleted ones included, as its index enforces. */
const assertSeNameFree = (
  items: Iterable<{ seName: string }>,
  seName: string,
  isSelf: (item: { seName: string }) => boolean = () => false,
): void => {
  for (const item of items) {
    if (item.seName === seName && !isSelf(item)) {
      throw new DuplicateSeNameError(seName);
    }
  }
};

/** Mirrors `catalogSort` in memory. Search relevance is approximated by position. */
const compareProducts =
  (sorting: ProductSorting) =>
  (a: Product, b: Product): number => {
    const byId = a.productId - b.productId;
    switch (sorting) {
      case ProductSorting.NameAsc:
        return a.name.localeCompare(b.name) || byId;
      case ProductSorting.NameDesc:
        return b.name.localeCompare(a.name) || byId;
      case ProductSorting.PriceAsc:
        return a.price - b.price || byId;
      case ProductSorting.PriceDesc:
        return b.price - a.price || byId;
      case ProductSorting.CreatedOn:
        return (
          (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0) || -byId
        );
      case ProductSorting.Position:
        return (
          a.displayOrder - b.displayOrder ||
          a.name.localeCompare(b.name) ||
          byId
        );
    }
  };

/** Stands in for the `products` collection, holding the test fixtures. */
class InMemoryProductRepository implements PublicApi<ProductRepository> {
  private readonly products = new Map<number, Product>();
  private nextId = 1004;

  reset(): void {
    this.products.clear();
    this.nextId = 1004;
    for (const product of [sneaker(), notebook(), eraser()]) {
      this.products.set(product.productId, product);
    }
  }

  /** Changes a product, as an administrator would. */
  update(productId: number, change: Partial<Product>): void {
    const product = this.products.get(productId);
    if (product) this.products.set(productId, { ...product, ...change });
  }

  /** Deleted products included, as they keep their seName. */
  findSeNameFamily(base: string): Promise<{ id: number; seName: string }[]> {
    return Promise.resolve(
      [...this.products.values()]
        .filter((p) => seNameFamily(base).test(p.seName))
        .map((p) => ({ id: p.productId, seName: p.seName })),
    );
  }

  private visible(): Product[] {
    return [...this.products.values()].filter(
      (product) => product.published && !product.deleted,
    );
  }

  private stored(productId: number): Product | undefined {
    const product = this.products.get(productId);
    return product && !product.deleted ? product : undefined;
  }

  /** Mirrors `catalogFilter`; text matches any word in the name, SKU or tags. */
  private inScope(
    scope: CatalogScope,
    filters: CatalogFilters = {},
  ): Product[] {
    const words = scope.text?.toLowerCase().split(/\s+/).filter(Boolean);
    return this.visible().filter(
      (p) =>
        (!scope.categoryIds ||
          p.categoryIds.some((id) => scope.categoryIds?.includes(id))) &&
        (scope.manufacturerId === undefined ||
          p.manufacturerIds.includes(scope.manufacturerId)) &&
        (!scope.showOnHomepage || p.showOnHomepage) &&
        (!words ||
          words.some((word) =>
            [p.name, p.sku ?? '', ...p.tags].some((text) =>
              text.toLowerCase().includes(word),
            ),
          )) &&
        (!filters.manufacturerIds?.length ||
          p.manufacturerIds.some((id) =>
            filters.manufacturerIds?.includes(id),
          )) &&
        (filters.priceMin === undefined || p.price >= filters.priceMin) &&
        (filters.priceMax === undefined || p.price <= filters.priceMax) &&
        (filters.specifications ?? []).every((wanted) =>
          p.specifications.some(
            (spec) =>
              spec.name === wanted.name && wanted.values.includes(spec.value),
          ),
        ),
    );
  }

  findPublished(productId: number): Promise<Product | null> {
    const product = this.products.get(productId);
    return Promise.resolve(
      product?.published && !product.deleted ? structuredClone(product) : null,
    );
  }

  findPublishedByIds(ids: readonly number[]): Promise<Product[]> {
    return Promise.resolve(
      [...new Set(ids)]
        .map((id) => this.products.get(id))
        .filter((product) => product?.published && !product.deleted)
        .map((product) => structuredClone(product as Product)),
    );
  }

  findCatalogPage(
    scope: CatalogScope,
    filters: CatalogFilters,
    sorting: ProductSorting,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const matching = this.inScope(scope, filters).sort(
      compareProducts(sorting),
    );
    const skip = skipOf(page);
    return Promise.resolve({
      items: structuredClone(matching.slice(skip, skip + page.pageSize)),
      totalCount: matching.length,
    });
  }

  findFilterOptions(scope: CatalogScope): Promise<CatalogFilterOptions> {
    const products = this.inScope(scope);
    const prices = products.map((product) => product.price);
    const specifications = new Map<string, Set<string>>();
    for (const spec of products.flatMap((product) => product.specifications)) {
      specifications.set(
        spec.name,
        (specifications.get(spec.name) ?? new Set()).add(spec.value),
      );
    }
    return Promise.resolve({
      priceRange:
        prices.length > 0
          ? { min: Math.min(...prices), max: Math.max(...prices) }
          : null,
      manufacturerIds: [
        ...new Set(products.flatMap((product) => product.manufacturerIds)),
      ].sort((a, b) => a - b),
      specifications: [...specifications]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, values]) => ({
          name,
          values: [...values].sort((a, b) => a.localeCompare(b)),
        })),
    });
  }

  existingIds(productIds: readonly number[]): Promise<Set<number>> {
    return Promise.resolve(
      new Set(productIds.filter((id) => this.stored(id) !== undefined)),
    );
  }

  findById(productId: number): Promise<Product | null> {
    const product = this.stored(productId);
    return Promise.resolve(product ? structuredClone(product) : null);
  }

  findAdminPage(
    query: AdminProductQuery,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const text = query.text?.toLowerCase();
    const matching = [...this.products.values()]
      .filter(
        (p) =>
          !p.deleted &&
          (!text ||
            [p.name, p.sku ?? '', p.seName].some((field) =>
              field.toLowerCase().includes(text),
            )) &&
          (query.categoryId === undefined ||
            p.categoryIds.includes(query.categoryId)) &&
          (query.manufacturerId === undefined ||
            p.manufacturerIds.includes(query.manufacturerId)) &&
          (query.published === undefined || p.published === query.published),
      )
      .sort((a, b) => b.productId - a.productId);
    const skip = skipOf(page);
    return Promise.resolve({
      items: structuredClone(matching.slice(skip, skip + page.pageSize)),
      totalCount: matching.length,
    });
  }

  /** The list's matches, as many as `limit`. */
  findAdminExport(query: AdminProductQuery, limit: number) {
    return this.findAdminPage(query, { pageNumber: 1, pageSize: limit }).then(
      (page) => page.items,
    );
  }

  /** Keys the combinations, as the schema's pre-validate hook does. */
  private keyed(input: ProductInput): ProductInput {
    return {
      ...input,
      combinations: input.combinations.map((combination) => ({
        ...combination,
        attributesKey: attributeValueKey(combination.attributes),
      })),
    };
  }

  create(input: ProductInput): Promise<Product> {
    assertSeNameFree(this.products.values(), input.seName);
    const now = new Date();
    const product: Product = {
      ...this.keyed(input),
      productId: this.nextId++,
      deleted: false,
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(product.productId, product);
    return Promise.resolve(structuredClone(product));
  }

  replace(
    productId: number,
    replacement: ProductReplacement,
  ): Promise<Product | null> {
    const product = this.stored(productId);
    if (!product) return Promise.resolve(null);
    const input = withStoredValues(replacement, product);
    assertSeNameFree(
      this.products.values(),
      input.seName,
      (other) => other === product,
    );
    const replaced = {
      ...product,
      ...this.keyed(input),
      updatedAt: new Date(),
    };
    this.products.set(productId, replaced);
    return Promise.resolve(structuredClone(replaced));
  }

  setPublished(productId: number, published: boolean): Promise<Product | null> {
    const product = this.stored(productId);
    if (!product) return Promise.resolve(null);
    product.published = published;
    return Promise.resolve(structuredClone(product));
  }

  /** Mirrors the conditional `$inc`: all of it or nothing. */
  reserveStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
  ): Promise<boolean> {
    const product = this.products.get(productId);
    if (!product?.published || product.deleted) return Promise.resolve(false);
    const holder =
      stockKey === null
        ? product
        : product.combinations.find((c) => c.attributesKey === stockKey);
    if (!holder || holder.stockQuantity < quantity) {
      return Promise.resolve(false);
    }
    holder.stockQuantity -= quantity;
    return Promise.resolve(true);
  }

  releaseStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
  ): Promise<void> {
    const product = this.products.get(productId);
    const holder =
      stockKey === null
        ? product
        : product?.combinations.find((c) => c.attributesKey === stockKey);
    if (holder) holder.stockQuantity += quantity;
    return Promise.resolve();
  }

  setStock(
    productId: number,
    attributesKey: string | null,
    stockQuantity: number,
  ): Promise<Product | null> {
    const product = this.stored(productId);
    if (!product) return Promise.resolve(null);
    if (attributesKey === null) {
      product.stockQuantity = stockQuantity;
    } else {
      const combination = product.combinations.find(
        (candidate) =>
          attributeValueKey(candidate.attributes) === attributesKey,
      );
      if (!combination) return Promise.resolve(null);
      combination.stockQuantity = stockQuantity;
    }
    return Promise.resolve(structuredClone(product));
  }

  softDelete(productId: number): Promise<boolean> {
    const product = this.stored(productId);
    if (product) product.deleted = true;
    return Promise.resolve(product !== undefined);
  }

  removeCategory(categoryId: number): Promise<void> {
    for (const product of this.products.values()) {
      product.categoryIds = product.categoryIds.filter(
        (id) => id !== categoryId,
      );
    }
    return Promise.resolve();
  }

  removeManufacturer(manufacturerId: number): Promise<void> {
    for (const product of this.products.values()) {
      product.manufacturerIds = product.manufacturerIds.filter(
        (id) => id !== manufacturerId,
      );
    }
    return Promise.resolve();
  }
}

/** Stands in for the `manufacturers` collection. */
class InMemoryManufacturerRepository implements PublicApi<ManufacturerRepository> {
  private readonly manufacturers = new Map<number, Manufacturer>();
  private nextId = 7;

  reset(): void {
    this.manufacturers.clear();
    this.nextId = 7;
    for (const manufacturer of [bata, matador]) {
      this.manufacturers.set(manufacturer.manufacturerId, { ...manufacturer });
    }
  }

  /** Deleted brands included, as they keep their seName. */
  findSeNameFamily(base: string): Promise<{ id: number; seName: string }[]> {
    return Promise.resolve(
      [...this.manufacturers.values()]
        .filter((m) => seNameFamily(base).test(m.seName))
        .map((m) => ({ id: m.manufacturerId, seName: m.seName })),
    );
  }

  private stored(): Manufacturer[] {
    return [...this.manufacturers.values()]
      .filter((manufacturer) => !manufacturer.deleted)
      .sort(
        (a, b) =>
          a.displayOrder - b.displayOrder ||
          a.name.localeCompare(b.name) ||
          a.manufacturerId - b.manufacturerId,
      );
  }

  findPublished(): Promise<Manufacturer[]> {
    return Promise.resolve(
      structuredClone(this.stored().filter((m) => m.published)),
    );
  }

  async findPublishedById(
    manufacturerId: number,
  ): Promise<Manufacturer | null> {
    const [found] = await this.findPublishedByIds([manufacturerId]);
    return found ?? null;
  }

  findPublishedByIds(ids: readonly number[]): Promise<Manufacturer[]> {
    return Promise.resolve(
      structuredClone(
        this.stored().filter(
          (m) => m.published && ids.includes(m.manufacturerId),
        ),
      ),
    );
  }

  findAll(): Promise<Manufacturer[]> {
    return Promise.resolve(structuredClone(this.stored()));
  }

  findById(manufacturerId: number): Promise<Manufacturer | null> {
    const found = this.stored().find(
      (m) => m.manufacturerId === manufacturerId,
    );
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  create(input: ManufacturerInput): Promise<Manufacturer> {
    assertSeNameFree(this.manufacturers.values(), input.seName);
    const manufacturer: Manufacturer = {
      ...input,
      manufacturerId: this.nextId++,
      deleted: false,
      createdAt: new Date(),
    };
    this.manufacturers.set(manufacturer.manufacturerId, manufacturer);
    return Promise.resolve(structuredClone(manufacturer));
  }

  update(
    manufacturerId: number,
    input: ManufacturerInput,
  ): Promise<Manufacturer | null> {
    const found = this.stored().find(
      (m) => m.manufacturerId === manufacturerId,
    );
    if (!found) return Promise.resolve(null);
    assertSeNameFree(
      this.manufacturers.values(),
      input.seName,
      (other) => other === found,
    );
    Object.assign(found, input);
    return Promise.resolve(structuredClone(found));
  }

  softDelete(manufacturerId: number): Promise<boolean> {
    const found = this.stored().find(
      (m) => m.manufacturerId === manufacturerId,
    );
    if (found) found.deleted = true;
    return Promise.resolve(found !== undefined);
  }
}

/** Stands in for the `categories` collection. */
class InMemoryCategoryRepository implements PublicApi<CategoryRepository> {
  private readonly categories = new Map<number, Category>();
  private nextId = 8;

  reset(): void {
    this.categories.clear();
    this.nextId = 8;
    for (const category of categories()) {
      this.categories.set(category.categoryId, category);
    }
  }

  /** Deleted categories included, as they keep their seName. */
  findSeNameFamily(base: string): Promise<{ id: number; seName: string }[]> {
    return Promise.resolve(
      [...this.categories.values()]
        .filter((c) => seNameFamily(base).test(c.seName))
        .map((c) => ({ id: c.categoryId, seName: c.seName })),
    );
  }

  private stored(): Category[] {
    return [...this.categories.values()]
      .filter((category) => !category.deleted)
      .sort(
        (a, b) =>
          a.displayOrder - b.displayOrder ||
          a.name.localeCompare(b.name) ||
          a.categoryId - b.categoryId,
      );
  }

  findAll(): Promise<Category[]> {
    return Promise.resolve(structuredClone(this.stored()));
  }

  findById(categoryId: number): Promise<Category | null> {
    const found = this.stored().find((c) => c.categoryId === categoryId);
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  create(input: CategoryInput): Promise<Category> {
    assertSeNameFree(this.categories.values(), input.seName);
    const category: Category = {
      ...input,
      categoryId: this.nextId++,
      deleted: false,
      createdAt: new Date(),
    };
    this.categories.set(category.categoryId, category);
    return Promise.resolve(structuredClone(category));
  }

  update(categoryId: number, input: CategoryInput): Promise<Category | null> {
    const found = this.stored().find((c) => c.categoryId === categoryId);
    if (!found) return Promise.resolve(null);
    assertSeNameFree(
      this.categories.values(),
      input.seName,
      (other) => other === found,
    );
    Object.assign(found, input);
    return Promise.resolve(structuredClone(found));
  }

  softDelete(categoryId: number): Promise<boolean> {
    const found = this.stored().find((c) => c.categoryId === categoryId);
    if (!found) return Promise.resolve(false);
    found.deleted = true;
    for (const child of this.stored()) {
      if (child.parentCategoryId === categoryId) {
        child.parentCategoryId = found.parentCategoryId;
      }
    }
    return Promise.resolve(true);
  }
}

/** Stands in for the `shopping_cart_items` collection: carts and wishlists. */
class InMemoryShoppingCartRepository implements PublicApi<ShoppingCartRepository> {
  /** Lines in the order they were added, as `find().sort(createdAt)`. */
  private lines: (DatedCartLine & { list: string })[] = [];
  private nextId = 1;

  clear(): void {
    this.lines = [];
    this.nextId = 1;
  }

  /** Test helper: pretends the owner's lines last changed at `when`. */
  touchOwner(ownerKey: string, when: Date): void {
    for (const line of this.lines) {
      if (line.list.startsWith(`${ownerKey}|`)) line.updatedAt = when;
    }
  }

  findOwnerPage(
    query: CartOwnerQuery,
    page: PageRequest,
  ): Promise<Page<CartOwnerList>> {
    const groups = new Map<string, (typeof this.lines)[number][]>();
    for (const line of this.lines) {
      const [owner, type] = line.list.split('|') as [string, ShoppingCartType];
      if (type !== query.type) continue;
      groups.set(owner, [...(groups.get(owner) ?? []), line]);
    }
    const lists = [...groups.entries()]
      .map(([owner, lines]): CartOwnerList => {
        const newest = [...lines].sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        );
        const customerId = owner.startsWith('customer:')
          ? Number(owner.slice('customer:'.length))
          : null;
        return {
          owner,
          customerId,
          deviceId: customerId === null ? owner.slice('guest:'.length) : null,
          lineCount: lines.length,
          totalQuantity: lines.reduce((sum, l) => sum + l.quantity, 0),
          updatedAt: newest[0].updatedAt,
          lines: newest.slice(0, MAX_OWNER_LINES).map((line) => ({
            ...this.toStored(line),
            createdAt: line.createdAt,
            updatedAt: line.updatedAt,
          })),
        };
      })
      .filter(
        (l) =>
          (query.customerId === undefined
            ? query.ownerType === undefined ||
              (l.customerId === null) === (query.ownerType === 'guest')
            : l.customerId === query.customerId) &&
          (query.productId === undefined ||
            l.lines.some((line) => line.productId === query.productId)) &&
          (!query.updatedFrom || l.updatedAt >= query.updatedFrom) &&
          (!query.updatedTo || l.updatedAt <= query.updatedTo),
      )
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    return Promise.resolve({
      items: lists.slice(skipOf(page), skipOf(page) + page.pageSize),
      totalCount: lists.length,
    });
  }

  deleteGuestLinesBefore(
    before: Date,
    type?: ShoppingCartType,
  ): Promise<number> {
    const stale = this.lines.filter((line) => {
      const [owner, list] = line.list.split('|') as [string, ShoppingCartType];
      return (
        owner.startsWith('guest:') &&
        line.updatedAt < before &&
        (type === undefined || list === type)
      );
    });
    this.lines = this.lines.filter((line) => !stale.includes(line));
    return Promise.resolve(stale.length);
  }

  /** One owner's cart or wishlist. */
  private listOf(owner: CartOwner, type: ShoppingCartType): string {
    return `${owner.key}|${type}`;
  }

  private inList(owner: CartOwner, type: ShoppingCartType) {
    const list = this.listOf(owner, type);
    return this.lines.filter((line) => line.list === list);
  }

  private find(
    owner: CartOwner,
    type: ShoppingCartType,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ) {
    return this.inList(owner, type).find(
      (candidate) =>
        candidate.productId === line.productId &&
        candidate.attributesKey === line.attributesKey,
    );
  }

  /** Sets the line's quantity, creating it with a new ObjectId-like id. */
  private save(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
  ): number {
    const existing = this.find(owner, type, line);
    const now = new Date();
    if (existing) {
      existing.quantity = quantity;
      existing.updatedAt = now;
    } else {
      this.lines.push({
        id: (this.nextId++).toString(16).padStart(24, '0'),
        list: this.listOf(owner, type),
        productId: line.productId,
        attributes: structuredClone(line.attributes),
        attributesKey: line.attributesKey,
        quantity,
        createdAt: now,
        updatedAt: now,
      });
    }
    return quantity;
  }

  private toStored(line: StoredCartLine): StoredCartLine {
    return structuredClone({
      id: line.id,
      productId: line.productId,
      attributes: line.attributes,
      attributesKey: line.attributesKey,
      quantity: line.quantity,
    });
  }

  findLineQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ): Promise<number> {
    return Promise.resolve(this.find(owner, type, line)?.quantity ?? 0);
  }

  addQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
  ): Promise<number> {
    const next = (this.find(owner, type, line)?.quantity ?? 0) + quantity;
    if (next > maxLineQuantity) {
      return Promise.reject(new CartLineLimitError(maxLineQuantity));
    }
    return Promise.resolve(this.save(owner, type, line, next));
  }

  mergeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
  ): Promise<number> {
    const current = this.find(owner, type, line)?.quantity ?? 0;
    return Promise.resolve(
      this.save(
        owner,
        type,
        line,
        Math.max(current, Math.min(current + quantity, maxLineQuantity)),
      ),
    );
  }

  takeLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
  ): Promise<StoredCartLine | null> {
    const list = this.listOf(owner, type);
    const taken = this.lines.find(
      (line) => line.list === list && line.id === lineId,
    );
    if (!taken) return Promise.resolve(null);
    this.lines = this.lines.filter((line) => line !== taken);
    return Promise.resolve(this.toStored(taken));
  }

  countProducts(owner: CartOwner, type: ShoppingCartType): Promise<number> {
    return Promise.resolve(
      this.inList(owner, type).reduce(
        (total, line) => total + line.quantity,
        0,
      ),
    );
  }

  hasProduct(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
  ): Promise<boolean> {
    return Promise.resolve(
      this.inList(owner, type).some((line) => line.productId === productId),
    );
  }

  findProductLines(
    owner: CartOwner,
    type: ShoppingCartType,
    productId: number,
  ): Promise<StoredCartLine[]> {
    return Promise.resolve(
      this.inList(owner, type)
        .filter((line) => line.productId === productId)
        .map((line) => this.toStored(line)),
    );
  }

  findByOwner(
    owner: CartOwner,
    type: ShoppingCartType,
  ): Promise<StoredCartLine[]> {
    return Promise.resolve(
      this.inList(owner, type).map((line) => this.toStored(line)),
    );
  }

  findLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
  ): Promise<StoredCartLine | null> {
    const line = this.inList(owner, type).find(
      (candidate) => candidate.id === lineId,
    );
    return Promise.resolve(line ? this.toStored(line) : null);
  }

  setQuantity(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
    quantity: number,
  ): Promise<boolean> {
    const line = this.inList(owner, type).find(
      (candidate) => candidate.id === lineId,
    );
    if (line) {
      line.quantity = quantity;
      line.updatedAt = new Date();
    }
    return Promise.resolve(line !== undefined);
  }

  deleteLine(
    owner: CartOwner,
    type: ShoppingCartType,
    lineId: string,
  ): Promise<boolean> {
    const list = this.listOf(owner, type);
    const before = this.lines.length;
    this.lines = this.lines.filter(
      (line) => !(line.list === list && line.id === lineId),
    );
    return Promise.resolve(this.lines.length < before);
  }

  deleteByOwner(owner: CartOwner, type: ShoppingCartType): Promise<number> {
    const list = this.listOf(owner, type);
    const before = this.lines.length;
    this.lines = this.lines.filter((line) => line.list !== list);
    return Promise.resolve(before - this.lines.length);
  }

  removeCheckedOutLines(
    owner: CartOwner,
    lines: readonly Pick<StoredCartLine, 'id' | 'quantity'>[],
  ): Promise<boolean> {
    const cart = this.inList(owner, ShoppingCartType.ShoppingCart);
    const matching = cart.filter((line) =>
      lines.some((l) => l.id === line.id && l.quantity === line.quantity),
    );
    if (matching.length !== lines.length) return Promise.resolve(false);
    this.lines = this.lines.filter((line) => !matching.includes(line));
    return Promise.resolve(true);
  }
}

/** Stands in for the `districts` and `cities` collections. */
const SEED_DISTRICTS: readonly District[] = [
  { districtId: 14, name: 'Dhaka', published: true, displayOrder: 0 },
  { districtId: 99, name: 'Closed', published: false, displayOrder: 0 },
  { districtId: 10, name: 'Chattogram', published: true, displayOrder: 0 },
];
const SEED_CITIES: readonly City[] = [
  {
    cityId: 6,
    districtId: 14,
    name: 'Mirpur',
    published: true,
    displayOrder: 0,
  },
  {
    cityId: 11,
    districtId: 14,
    name: 'Closed',
    published: false,
    displayOrder: 0,
  },
  {
    cityId: 4,
    districtId: 14,
    name: 'Gulshan',
    published: true,
    displayOrder: 0,
  },
];

/** Stands in for the `districts` and `cities` collections. */
class InMemoryDirectoryRepository implements PublicApi<DirectoryRepository> {
  private districts: District[] = [];
  private cities: City[] = [];
  private lastId = 0;

  constructor() {
    this.clear();
  }

  /** Back to the seeded districts and cities. */
  clear(): void {
    this.districts = structuredClone([...SEED_DISTRICTS]);
    this.cities = structuredClone([...SEED_CITIES]);
    this.lastId = 100;
  }

  private static ordered<T extends { displayOrder: number; name: string }>(
    items: T[],
  ): T[] {
    return [...items].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name),
    );
  }

  private static sameName(a: string, b: string): boolean {
    return a.localeCompare(b, 'en', { sensitivity: 'accent' }) === 0;
  }

  findPublishedDistricts(): Promise<District[]> {
    return Promise.resolve(
      InMemoryDirectoryRepository.ordered(
        this.districts.filter((d) => d.published),
      ),
    );
  }

  findPublishedDistrict(districtId: number): Promise<District | null> {
    return Promise.resolve(
      this.districts.find((d) => d.published && d.districtId === districtId) ??
        null,
    );
  }

  findPublishedCities(districtId: number): Promise<City[]> {
    return Promise.resolve(
      InMemoryDirectoryRepository.ordered(
        this.cities.filter((c) => c.published && c.districtId === districtId),
      ),
    );
  }

  findPublishedCitiesByIds(cityIds: readonly number[]): Promise<City[]> {
    return Promise.resolve(
      this.cities.filter((c) => c.published && cityIds.includes(c.cityId)),
    );
  }

  findDistrictPage(
    query: DistrictQuery,
    page: PageRequest,
  ): Promise<Page<District>> {
    const matching = InMemoryDirectoryRepository.ordered(
      this.districts.filter(
        (d) =>
          (query.text === undefined ||
            d.name.toLowerCase().includes(query.text.toLowerCase())) &&
          (query.published === undefined || d.published === query.published),
      ),
    );
    return Promise.resolve({
      items: structuredClone(
        matching.slice(skipOf(page), skipOf(page) + page.pageSize),
      ),
      totalCount: matching.length,
    });
  }

  findDistrict(districtId: number): Promise<District | null> {
    const district = this.districts.find((d) => d.districtId === districtId);
    return Promise.resolve(district ? structuredClone(district) : null);
  }

  countCitiesByDistrict(
    districtIds: readonly number[],
  ): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    for (const city of this.cities) {
      if (districtIds.includes(city.districtId)) {
        counts.set(city.districtId, (counts.get(city.districtId) ?? 0) + 1);
      }
    }
    return Promise.resolve(counts);
  }

  findCities(districtId: number): Promise<City[]> {
    return Promise.resolve(
      structuredClone(
        InMemoryDirectoryRepository.ordered(
          this.cities.filter((c) => c.districtId === districtId),
        ),
      ),
    );
  }

  findCity(cityId: number): Promise<City | null> {
    const city = this.cities.find((c) => c.cityId === cityId);
    return Promise.resolve(city ? structuredClone(city) : null);
  }

  findAllDistricts(): Promise<District[]> {
    return Promise.resolve(
      structuredClone(InMemoryDirectoryRepository.ordered(this.districts)),
    );
  }

  findAllCities(): Promise<City[]> {
    return Promise.resolve(
      structuredClone(InMemoryDirectoryRepository.ordered(this.cities)),
    );
  }

  insertPlaces(
    districts: readonly District[],
    cities: readonly City[],
  ): Promise<void> {
    this.districts.push(...structuredClone(districts));
    this.cities.push(...structuredClone(cities));
    return Promise.resolve();
  }

  createDistrict(input: PlaceInput): Promise<District> {
    if (
      this.districts.some((d) =>
        InMemoryDirectoryRepository.sameName(d.name, input.name),
      )
    ) {
      return Promise.reject(new DuplicatePlaceNameError(input.name));
    }
    const district = { districtId: ++this.lastId, ...input };
    this.districts.push(district);
    return Promise.resolve(structuredClone(district));
  }

  updateDistrict(
    districtId: number,
    input: PlaceInput,
  ): Promise<District | null> {
    const district = this.districts.find((d) => d.districtId === districtId);
    if (!district) return Promise.resolve(null);
    if (
      this.districts.some(
        (d) =>
          d.districtId !== districtId &&
          InMemoryDirectoryRepository.sameName(d.name, input.name),
      )
    ) {
      return Promise.reject(new DuplicatePlaceNameError(input.name));
    }
    Object.assign(district, input);
    return Promise.resolve(structuredClone(district));
  }

  deleteUnpublishedDistrict(districtId: number): Promise<boolean> {
    const before = this.districts.length;
    this.districts = this.districts.filter(
      (d) => d.districtId !== districtId || d.published,
    );
    return Promise.resolve(this.districts.length < before);
  }

  createCity(districtId: number, input: PlaceInput): Promise<City> {
    if (
      this.cities.some(
        (c) =>
          c.districtId === districtId &&
          InMemoryDirectoryRepository.sameName(c.name, input.name),
      )
    ) {
      return Promise.reject(new DuplicatePlaceNameError(input.name));
    }
    const city = { cityId: ++this.lastId, districtId, ...input };
    this.cities.push(city);
    return Promise.resolve(structuredClone(city));
  }

  updateCity(cityId: number, input: PlaceInput): Promise<City | null> {
    const city = this.cities.find((c) => c.cityId === cityId);
    if (!city) return Promise.resolve(null);
    if (
      this.cities.some(
        (c) =>
          c.cityId !== cityId &&
          c.districtId === city.districtId &&
          InMemoryDirectoryRepository.sameName(c.name, input.name),
      )
    ) {
      return Promise.reject(new DuplicatePlaceNameError(input.name));
    }
    Object.assign(city, input);
    return Promise.resolve(structuredClone(city));
  }

  deleteUnpublishedCity(cityId: number): Promise<boolean> {
    const before = this.cities.length;
    this.cities = this.cities.filter((c) => c.cityId !== cityId || c.published);
    return Promise.resolve(this.cities.length < before);
  }
}

/** Stands in for the `settings` collection. */
class InMemorySettingsRepository implements PublicApi<SettingsRepository> {
  private stored: StoreSettingsRecord | null = null;

  clear(): void {
    this.stored = null;
  }

  findSettings(): Promise<StoreSettingsRecord | null> {
    return Promise.resolve(this.stored ? structuredClone(this.stored) : null);
  }

  saveSettings(values: Partial<SettingValues>): Promise<void> {
    this.stored = { ...this.stored, ...values, _id: 'store' };
    return Promise.resolve();
  }
}

/** Stands in for the `shipping_methods` collection. */
class InMemoryShippingMethodRepository implements PublicApi<ShippingMethodRepository> {
  private methods: ShippingMethod[] = [];
  private lastId = 0;

  clear(): void {
    this.methods = [];
    this.lastId = 0;
  }

  private sorted(methods: ShippingMethod[]): ShippingMethod[] {
    return structuredClone(methods).sort(
      (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name),
    );
  }

  findActive(): Promise<ShippingMethod[]> {
    return Promise.resolve(this.sorted(this.methods.filter((m) => m.active)));
  }

  findAll(): Promise<ShippingMethod[]> {
    return Promise.resolve(this.sorted(this.methods));
  }

  findById(shippingMethodId: number): Promise<ShippingMethod | null> {
    const method = this.methods.find(
      (m) => m.shippingMethodId === shippingMethodId,
    );
    return Promise.resolve(method ? structuredClone(method) : null);
  }

  create(input: ShippingMethodInput): Promise<ShippingMethod> {
    const now = new Date();
    const method = {
      ...input,
      shippingMethodId: ++this.lastId,
      createdAt: now,
      updatedAt: now,
    };
    this.methods.push(method);
    return Promise.resolve(structuredClone(method));
  }

  update(
    shippingMethodId: number,
    input: ShippingMethodInput,
  ): Promise<ShippingMethod | null> {
    const method = this.methods.find(
      (m) => m.shippingMethodId === shippingMethodId,
    );
    if (method) Object.assign(method, input, { updatedAt: new Date() });
    return this.findById(shippingMethodId);
  }

  delete(shippingMethodId: number): Promise<boolean> {
    const before = this.methods.length;
    this.methods = this.methods.filter(
      (m) => m.shippingMethodId !== shippingMethodId,
    );
    return Promise.resolve(this.methods.length < before);
  }
}

/** Stands in for the `shipping_rates` collection and its unique place index. */
class InMemoryShippingRateRepository implements PublicApi<ShippingRateRepository> {
  private rates: ShippingRate[] = [];
  private lastId = 0;

  clear(): void {
    this.rates = [];
    this.lastId = 0;
  }

  countForPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    return Promise.resolve(
      this.rates.filter((r) =>
        'districtId' in place
          ? r.districtId === place.districtId
          : r.cityId === place.cityId,
      ).length,
    );
  }

  findForAddress(
    shippingMethodIds: readonly number[],
    districtId: number,
    cityId: number | null,
  ): Promise<ShippingRate[]> {
    return Promise.resolve(
      structuredClone(
        this.rates.filter(
          (r) =>
            shippingMethodIds.includes(r.shippingMethodId) &&
            ((r.districtId === districtId &&
              (r.cityId === null || r.cityId === cityId)) ||
              (r.districtId === null && r.cityId === null)),
        ),
      ),
    );
  }

  findPage(
    query: ShippingRateQuery,
    page: PageRequest,
  ): Promise<Page<ShippingRate>> {
    const order = (value: number | null) => value ?? -1;
    const matches = this.rates
      .filter(
        (r) =>
          (query.shippingMethodId === undefined ||
            r.shippingMethodId === query.shippingMethodId) &&
          (query.districtId === undefined || r.districtId === query.districtId),
      )
      .sort(
        (a, b) =>
          a.shippingMethodId - b.shippingMethodId ||
          order(a.districtId) - order(b.districtId) ||
          order(a.cityId) - order(b.cityId),
      );
    return Promise.resolve({
      items: structuredClone(
        matches.slice(skipOf(page), skipOf(page) + page.pageSize),
      ),
      totalCount: matches.length,
    });
  }

  findById(shippingRateId: number): Promise<ShippingRate | null> {
    const rate = this.rates.find((r) => r.shippingRateId === shippingRateId);
    return Promise.resolve(rate ? structuredClone(rate) : null);
  }

  create(input: ShippingRateInput): Promise<ShippingRate> {
    this.assertPlaceFree(input);
    const now = new Date();
    const rate = {
      ...input,
      shippingRateId: ++this.lastId,
      createdAt: now,
      updatedAt: now,
    };
    this.rates.push(rate);
    return Promise.resolve(structuredClone(rate));
  }

  update(
    shippingRateId: number,
    input: ShippingRateInput,
  ): Promise<ShippingRate | null> {
    const rate = this.rates.find((r) => r.shippingRateId === shippingRateId);
    if (!rate) return Promise.resolve(null);
    this.assertPlaceFree(input, shippingRateId);
    Object.assign(rate, input, { updatedAt: new Date() });
    return this.findById(shippingRateId);
  }

  delete(shippingRateId: number): Promise<boolean> {
    const before = this.rates.length;
    this.rates = this.rates.filter((r) => r.shippingRateId !== shippingRateId);
    return Promise.resolve(this.rates.length < before);
  }

  deleteByMethod(shippingMethodId: number): Promise<number> {
    const before = this.rates.length;
    this.rates = this.rates.filter(
      (r) => r.shippingMethodId !== shippingMethodId,
    );
    return Promise.resolve(before - this.rates.length);
  }

  private assertPlaceFree(input: ShippingRateInput, exceptId?: number): void {
    const taken = this.rates.some(
      (r) =>
        r.shippingRateId !== exceptId &&
        r.shippingMethodId === input.shippingMethodId &&
        r.districtId === input.districtId &&
        r.cityId === input.cityId,
    );
    if (taken) throw new DuplicateShippingRateError(input);
  }
}

/** Stands in for the `orders` collection and its unique idempotency index. */
class InMemoryOrderRepository implements PublicApi<OrderRepository> {
  private orders: Order[] = [];
  private lastId = 0;

  clear(): void {
    this.orders = [];
    this.lastId = 0;
  }

  all(): Order[] {
    return structuredClone(this.orders);
  }

  nextOrderId(): Promise<number> {
    return Promise.resolve(++this.lastId);
  }

  create(order: OrderInput): Promise<Order> {
    if (
      this.orders.some(
        (o) =>
          o.ownerKey === order.ownerKey &&
          o.idempotencyKey === order.idempotencyKey,
      )
    ) {
      return Promise.reject(new DuplicateOrderError());
    }
    const now = new Date();
    const saved = { ...structuredClone(order), createdAt: now, updatedAt: now };
    this.orders.push(saved);
    return Promise.resolve(structuredClone(saved));
  }

  findById(orderId: number): Promise<Order | null> {
    const order = this.orders.find((o) => o.orderId === orderId);
    return Promise.resolve(order ? structuredClone(order) : null);
  }

  findByIdempotencyKey(
    ownerKey: string,
    idempotencyKey: string,
  ): Promise<Order | null> {
    const order = this.orders.find(
      (o) => o.ownerKey === ownerKey && o.idempotencyKey === idempotencyKey,
    );
    return Promise.resolve(order ? structuredClone(order) : null);
  }

  findCustomerPage(
    customerId: number,
    page: PageRequest,
  ): Promise<Page<Order>> {
    return Promise.resolve(this.page((o) => o.customerId === customerId, page));
  }

  /** Mirrors the filters of `findAdminPage`. */
  findAdminPage(
    query: AdminOrderQuery,
    page: PageRequest,
  ): Promise<Page<Order>> {
    const text = query.q?.toLowerCase();
    return Promise.resolve(
      this.page(
        (o) =>
          (!query.orderStatus || o.orderStatus === query.orderStatus) &&
          (!query.paymentStatus || o.paymentStatus === query.paymentStatus) &&
          (!query.shippingStatus ||
            o.shippingStatus === query.shippingStatus) &&
          (query.customerId === undefined ||
            o.customerId === query.customerId) &&
          (!query.createdFrom || (o.createdAt ?? 0) >= query.createdFrom) &&
          (!query.createdTo || (o.createdAt ?? 0) <= query.createdTo) &&
          (!text ||
            [
              o.customOrderNumber,
              o.customerEmail,
              o.shippingAddress.phone,
            ].some((value) => value?.toLowerCase().includes(text))),
        page,
      ),
    );
  }

  /** The list's matches, as many as `limit`. */
  findAdminExport(query: AdminOrderQuery, limit: number) {
    return this.findAdminPage(query, { pageNumber: 1, pageSize: limit }).then(
      (page) => page.items,
    );
  }

  transition(
    orderId: number,
    from: OrderState,
    change: Pick<OrderChange, 'state' | 'timestamps'>,
    note: OrderNote,
  ): Promise<Order | null> {
    const order = this.orders.find(
      (o) =>
        o.orderId === orderId &&
        o.orderStatus === from.orderStatus &&
        o.paymentStatus === from.paymentStatus &&
        o.shippingStatus === from.shippingStatus,
    );
    if (!order) return Promise.resolve(null);
    Object.assign(order, change.state, change.timestamps);
    order.notes.push(structuredClone(note));
    this.touch(order);
    return this.findById(orderId);
  }

  /** Mirrors `applyEdit`: only the version read, only while editable. */
  applyEdit(
    orderId: number,
    updatedAt: Date,
    fields: OrderEditFields,
    notes: OrderNote[],
  ): Promise<Order | null> {
    const order = this.orders.find(
      (o) =>
        o.orderId === orderId &&
        o.updatedAt?.getTime() === updatedAt.getTime() &&
        editability(stateOf(o)).editable,
    );
    if (!order) return Promise.resolve(null);
    Object.assign(order, structuredClone(fields));
    order.notes.push(...structuredClone(notes));
    this.touch(order);
    return this.findById(orderId);
  }

  addNote(orderId: number, note: OrderNote): Promise<Order | null> {
    const order = this.orders.find((o) => o.orderId === orderId);
    if (!order || order.notes.length >= MAX_ORDER_NOTES) {
      return Promise.resolve(null);
    }
    order.notes.push(structuredClone(note));
    this.touch(order);
    return this.findById(orderId);
  }

  /** As Mongoose's timestamps: every change moves `updatedAt` on. */
  private touch(order: Order): void {
    order.updatedAt = new Date(
      Math.max(Date.now(), (order.updatedAt?.getTime() ?? 0) + 1),
    );
  }

  /** Newest first, as `{ createdAt: -1, orderId: -1 }`. */
  private page(
    matches: (order: Order) => boolean,
    { pageNumber, pageSize }: PageRequest,
  ): Page<Order> {
    const found = this.orders
      .filter(matches)
      .sort(
        (a, b) =>
          (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0) ||
          b.orderId - a.orderId,
      );
    const start = (pageNumber - 1) * pageSize;
    return {
      items: structuredClone(found.slice(start, start + pageSize)),
      totalCount: found.length,
    };
  }
}

/** Mirrors `DiscountRepository`, with its coupon code index and usage counts. */
class InMemoryDiscountRepository implements PublicApi<DiscountRepository> {
  private discounts = new Map<number, Discount>();
  private lastId = 0;

  clear(): void {
    this.discounts.clear();
    this.lastId = 0;
  }

  /** Stores a discount as it is, e.g. one from the fixtures. */
  put(discount: Discount): void {
    this.discounts.set(discount.discountId, structuredClone(discount));
    this.lastId = Math.max(this.lastId, discount.discountId);
  }

  /** The stored discount, e.g. to read its usage count. */
  get(discountId: number): Discount | undefined {
    const discount = this.discounts.get(discountId);
    return discount && structuredClone(discount);
  }

  findCurrent(now: Date): Promise<Discount[]> {
    return this.found(
      (d) =>
        d.active &&
        (d.startDate === null || d.startDate <= now) &&
        (d.endDate === null || d.endDate >= now),
    );
  }

  findByCouponCodes(couponCodes: readonly string[]): Promise<Discount[]> {
    return this.found(
      (d) => d.couponCode !== null && couponCodes.includes(d.couponCode),
    );
  }

  findByIds(discountIds: readonly number[]): Promise<Discount[]> {
    return this.found((d) => discountIds.includes(d.discountId));
  }

  findById(discountId: number): Promise<Discount | null> {
    return Promise.resolve(this.get(discountId) ?? null);
  }

  /** Newest first, as `{ discountId: -1 }`. */
  findPage(query: DiscountQuery, page: PageRequest): Promise<Page<Discount>> {
    const text = query.q?.toLowerCase();
    const found = [...this.discounts.values()]
      .filter(
        (d) =>
          (query.discountType === undefined ||
            d.discountType === query.discountType) &&
          (query.active === undefined || d.active === query.active) &&
          (!text ||
            [d.name, d.couponCode].some((value) =>
              value?.toLowerCase().includes(text),
            )),
      )
      .sort((a, b) => b.discountId - a.discountId);
    const start = (page.pageNumber - 1) * page.pageSize;
    return Promise.resolve({
      items: structuredClone(found.slice(start, start + page.pageSize)),
      totalCount: found.length,
    });
  }

  create(input: DiscountInput): Promise<Discount> {
    this.checkCouponCode(input, null);
    const now = new Date();
    const discount: Discount = {
      ...structuredClone(input),
      discountId: ++this.lastId,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.discounts.set(discount.discountId, discount);
    return Promise.resolve(structuredClone(discount));
  }

  update(discountId: number, input: DiscountInput): Promise<Discount | null> {
    const stored = this.discounts.get(discountId);
    if (!stored) return Promise.resolve(null);
    this.checkCouponCode(input, discountId);
    Object.assign(stored, structuredClone(input), { updatedAt: new Date() });
    return this.findById(discountId);
  }

  delete(discountId: number): Promise<boolean> {
    return Promise.resolve(this.discounts.delete(discountId));
  }

  takeUse(discountId: number): Promise<boolean> {
    const discount = this.discounts.get(discountId);
    if (
      !discount?.active ||
      (discount.discountLimitation === DiscountLimitation.NTimesOnly &&
        discount.usageCount >= discount.limitationTimes)
    ) {
      return Promise.resolve(false);
    }
    discount.usageCount++;
    return Promise.resolve(true);
  }

  removeTarget(
    field: 'productIds' | 'categoryIds' | 'manufacturerIds',
    id: number,
  ): Promise<void> {
    for (const discount of this.discounts.values()) {
      discount[field] = discount[field].filter((target) => target !== id);
    }
    return Promise.resolve();
  }

  giveBackUses(
    discountIds: readonly number[],
    _session: unknown,
    { onlyIfLimited = false }: { onlyIfLimited?: boolean } = {},
  ): Promise<void> {
    for (const discountId of new Set(discountIds)) {
      const discount = this.discounts.get(discountId);
      if (
        discount &&
        (!onlyIfLimited ||
          discount.discountLimitation !== DiscountLimitation.Unlimited) &&
        discount.usageCount > 0
      ) {
        discount.usageCount--;
      }
    }
    return Promise.resolve();
  }

  private found(matches: (discount: Discount) => boolean): Promise<Discount[]> {
    return Promise.resolve(
      structuredClone(
        [...this.discounts.values()]
          .filter(matches)
          .sort((a, b) => a.discountId - b.discountId),
      ),
    );
  }

  /** The unique index on `couponCode`. */
  private checkCouponCode(input: DiscountInput, discountId: number | null) {
    if (
      input.couponCode !== null &&
      [...this.discounts.values()].some(
        (d) => d.couponCode === input.couponCode && d.discountId !== discountId,
      )
    ) {
      throw new DuplicateCouponCodeError(input.couponCode);
    }
  }
}

class InMemoryDiscountUsageRepository implements PublicApi<DiscountUsageRepository> {
  private usages: DiscountUsage[] = [];

  clear(): void {
    this.usages = [];
  }

  all(): DiscountUsage[] {
    return structuredClone(this.usages);
  }

  countByCustomer(
    discountIds: readonly number[],
    customerId: number,
  ): Promise<Map<number, number>> {
    return Promise.resolve(
      this.count(
        (u) =>
          discountIds.includes(u.discountId) && u.customerId === customerId,
      ),
    );
  }

  countByDiscount(
    discountIds: readonly number[],
  ): Promise<Map<number, number>> {
    return Promise.resolve(
      this.count((u) => discountIds.includes(u.discountId)),
    );
  }

  create(usages: readonly DiscountUsage[]): Promise<void> {
    this.usages.push(...structuredClone(usages));
    return Promise.resolve();
  }

  deleteByOrder(orderId: number): Promise<DiscountUsage[]> {
    const removed = this.usages.filter((u) => u.orderId === orderId);
    this.usages = this.usages.filter((u) => u.orderId !== orderId);
    return Promise.resolve(removed);
  }

  /** Newest first, as `{ createdAt: -1, orderId: -1 }`. */
  findPage(
    discountId: number,
    { pageNumber, pageSize }: PageRequest,
  ): Promise<Page<DiscountUsage>> {
    const found = this.usages
      .filter((u) => u.discountId === discountId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.orderId - a.orderId,
      );
    const start = (pageNumber - 1) * pageSize;
    return Promise.resolve({
      items: structuredClone(found.slice(start, start + pageSize)),
      totalCount: found.length,
    });
  }

  private count(matches: (usage: DiscountUsage) => boolean) {
    const counts = new Map<number, number>();
    for (const usage of this.usages.filter(matches)) {
      counts.set(usage.discountId, (counts.get(usage.discountId) ?? 0) + 1);
    }
    return counts;
  }
}

/** The coupon codes of each cart owner, by owner key. */
class InMemoryCartStateRepository implements PublicApi<CartStateRepository> {
  private readonly states = new Map<string, string[]>();

  clear(): void {
    this.states.clear();
  }

  couponCodes(owner: CartOwner): Promise<string[]> {
    return Promise.resolve([...(this.states.get(owner.key) ?? [])]);
  }

  /** Every guest state counts as stale: the fake keeps no dates. */
  deleteGuestStatesBefore(): Promise<number> {
    const guests = [...this.states.keys()].filter((key) =>
      key.startsWith('guest:'),
    );
    for (const key of guests) this.states.delete(key);
    return Promise.resolve(guests.length);
  }

  addCouponCode(
    owner: CartOwner,
    couponCode: string,
    max: number,
  ): Promise<CouponCodeAdded> {
    const codes = this.states.get(owner.key) ?? [];
    if (codes.includes(couponCode)) {
      return Promise.resolve(CouponCodeAdded.AlreadyApplied);
    }
    if (codes.length >= max) return Promise.resolve(CouponCodeAdded.Full);
    this.states.set(owner.key, [...codes, couponCode]);
    return Promise.resolve(CouponCodeAdded.Added);
  }

  removeCouponCode(owner: CartOwner, couponCode: string): Promise<boolean> {
    const codes = this.states.get(owner.key) ?? [];
    if (!codes.includes(couponCode)) return Promise.resolve(false);
    this.states.set(
      owner.key,
      codes.filter((code) => code !== couponCode),
    );
    return Promise.resolve(true);
  }

  clearCouponCodes(owner: CartOwner): Promise<void> {
    if (this.states.has(owner.key)) this.states.set(owner.key, []);
    return Promise.resolve();
  }

  deleteByOwner(owner: CartOwner): Promise<void> {
    this.states.delete(owner.key);
    return Promise.resolve();
  }
}

/** The throttler's counts in memory, counted as MongoThrottlerStorage counts. */
class InMemoryThrottlerStorage implements PublicApi<MongoThrottlerStorage> {
  private readonly windows = new Map<string, RateLimitWindow>();

  clear(): void {
    this.windows.clear();
  }

  increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerRecord> {
    const now = new Date();
    const window = nextRateLimitWindow(
      this.windows.get(key) ?? null,
      ttl,
      limit,
      blockDuration,
      now,
    );
    this.windows.set(key, window);
    return Promise.resolve(toThrottlerRecord(window, now));
  }
}

/** The email outbox in memory, with QueuedEmailRepository's behaviour. */
class InMemoryQueuedEmailRepository implements PublicApi<QueuedEmailRepository> {
  readonly emails: QueuedEmail[] = [];

  clear(): void {
    this.emails.length = 0;
  }

  insertMany(emails: readonly QueuedEmailInput[]): Promise<void> {
    for (const email of emails) {
      this.emails.push({
        ...email,
        redacted: email.redacted ?? false,
        claimId: email.claimId ?? null,
        sentTries: email.claimId ? 1 : 0,
        sentAt: null,
        lockedUntil: null,
        lastError: null,
        createdAt: new Date(),
      });
    }
    return Promise.resolve();
  }

  claimNext(
    now: Date,
    lockedUntil: Date,
    maxTries: number,
  ): Promise<ClaimedEmail | null> {
    const due = this.emails
      .filter(
        (email) =>
          email.sentAt === null &&
          email.sentTries < maxTries &&
          email.nextAttemptAt <= now &&
          !email.redacted &&
          (email.lockedUntil === null || email.lockedUntil <= now),
      )
      .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime());
    if (due.length === 0) return Promise.resolve(null);
    const claimId = randomUUID();
    Object.assign(due[0], { lockedUntil, claimId });
    due[0].sentTries += 1;
    return Promise.resolve({ ...due[0], claimId });
  }

  markSent(queuedEmailId: number, sentAt: Date): Promise<void> {
    const email = this.emails.find(
      (e) => e.queuedEmailId === queuedEmailId && e.sentAt === null,
    );
    if (email) {
      Object.assign(email, {
        sentAt,
        lockedUntil: null,
        claimId: null,
        lastError: null,
      });
    }
    return Promise.resolve();
  }

  markFailed(
    queuedEmailId: number,
    claimId: string,
    error: string,
    nextAttemptAt: Date,
  ): Promise<boolean> {
    const email = this.emails.find(
      (e) =>
        e.queuedEmailId === queuedEmailId &&
        e.claimId === claimId &&
        e.sentAt === null,
    );
    if (email) {
      Object.assign(email, {
        lockedUntil: null,
        claimId: null,
        lastError: error,
        nextAttemptAt,
      });
    }
    return Promise.resolve(email !== undefined);
  }

  findPage(
    query: QueuedEmailQuery,
    page: PageRequest,
  ): Promise<Page<QueuedEmailSummary>> {
    const q = query.q?.toLowerCase();
    const matches = this.emails
      .filter((email) => {
        if (query.status && statusOf(email) !== query.status) return false;
        if (query.orderId !== undefined && email.orderId !== query.orderId) {
          return false;
        }
        return (
          !q ||
          email.to.toLowerCase().includes(q) ||
          email.subject.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.queuedEmailId - a.queuedEmailId);
    const start = skipOf(page);
    const items = matches
      .slice(start, start + page.pageSize)
      .map(({ html, text, ...summary }) => {
        void html;
        void text;
        return { ...summary };
      });
    return Promise.resolve({ items, totalCount: matches.length });
  }

  findById(queuedEmailId: number): Promise<QueuedEmail | null> {
    const email = this.emails.find((e) => e.queuedEmailId === queuedEmailId);
    return Promise.resolve(email ? { ...email } : null);
  }
}

/** Records what would have gone out over SMTP; `failNext` makes sends fail. */
class RecordingEmailSender implements EmailSender {
  readonly sent: OutgoingEmail[] = [];
  failNext = 0;

  clear(): void {
    this.sent.length = 0;
    this.failNext = 0;
  }

  send(email: OutgoingEmail): Promise<void> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      return Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:587'));
    }
    this.sent.push(email);
    return Promise.resolve();
  }
}

/** The activity log in memory, filtered as ActivityLogRepository filters. */
class InMemoryActivityLogRepository implements PublicApi<ActivityLogRepository> {
  readonly entries: ActivityLog[] = [];

  clear(): void {
    this.entries.length = 0;
  }

  insert(entry: ActivityLogInput): Promise<void> {
    this.entries.push({ ...entry, createdAt: new Date() });
    return Promise.resolve();
  }

  findPage(
    query: ActivityLogQuery,
    page: PageRequest,
  ): Promise<Page<ActivityLog>> {
    const q = query.q?.toLowerCase();
    const matches = this.entries
      .filter(
        (entry) =>
          (query.customerId === undefined ||
            entry.customerId === query.customerId) &&
          (!query.permission || entry.permission === query.permission) &&
          (!query.createdFrom || entry.createdAt! >= query.createdFrom) &&
          (!query.createdTo || entry.createdAt! <= query.createdTo) &&
          (!q ||
            entry.route.toLowerCase().includes(q) ||
            !!entry.summary?.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.activityLogId - a.activityLogId);
    const start = skipOf(page);
    return Promise.resolve({
      items: matches.slice(start, start + page.pageSize),
      totalCount: matches.length,
    });
  }
}

/** Keeps uploaded pictures in memory instead of sending them to Cloudinary. */
class FakePictureStorage extends PictureStorage {
  enabled = true;
  readonly stored: { bytes: Uint8Array; type: PictureType }[] = [];

  clear(): void {
    this.enabled = true;
    this.stored.length = 0;
  }

  store(picture: { bytes: Uint8Array; type: PictureType }) {
    this.stored.push(picture);
    const url = `https://res.cloudinary.test/image/upload/v1/rs-stationers/picture-${this.stored.length}`;
    return Promise.resolve({
      publicId: `rs-stationers/picture-${this.stored.length}`,
      imageUrl: `${url}?size=600`,
      thumbImageUrl: `${url}?size=150`,
      fullSizeImageUrl: url,
      width: 640,
      height: 480,
    });
  }
}

/** Named sequences in memory, as IdSequenceService hands them out. */
class InMemoryIdSequences implements PublicApi<IdSequenceService> {
  private readonly sequences = new Map<string, number>();

  clear(): void {
    this.sequences.clear();
  }

  async next(name: IdSequenceName): Promise<number> {
    const [id] = await this.reserve(name, 1);
    return id;
  }

  reserve(name: IdSequenceName, count: number): Promise<number[]> {
    if (count <= 0) return Promise.resolve([]);
    const last = this.sequences.get(name) ?? 0;
    this.sequences.set(name, last + count);
    return Promise.resolve(
      Array.from({ length: count }, (_, i) => last + 1 + i),
    );
  }

  ensureAtLeast(name: IdSequenceName, value: number): Promise<void> {
    this.sequences.set(name, Math.max(this.sequences.get(name) ?? 0, value));
    return Promise.resolve();
  }
}

/** Runs the work without a transaction: the fakes have none to roll back. */
const passThroughTransactions: PublicApi<TransactionRunner> = {
  run: (work) => work({} as ClientSession),
};

const productRepository = new InMemoryProductRepository();
const manufacturerRepository = new InMemoryManufacturerRepository();
const categoryRepository = new InMemoryCategoryRepository();
const shoppingCartRepository = new InMemoryShoppingCartRepository();
const settingsRepository = new InMemorySettingsRepository();
const directoryRepository = new InMemoryDirectoryRepository();
const shippingMethodRepository = new InMemoryShippingMethodRepository();
const shippingRateRepository = new InMemoryShippingRateRepository();
const orderRepository = new InMemoryOrderRepository();
const discountRepository = new InMemoryDiscountRepository();
const discountUsageRepository = new InMemoryDiscountUsageRepository();
const cartStateRepository = new InMemoryCartStateRepository();
const throttlerStorage = new InMemoryThrottlerStorage();
const queuedEmailRepository = new InMemoryQueuedEmailRepository();
const emailSender = new RecordingEmailSender();
/** Work left for after the response; tests run it with `runAll`. */
const backgroundWork = new TestBackgroundWork();
const idSequences = new InMemoryIdSequences();
const activityLogRepository = new InMemoryActivityLogRepository();
const pictureStorage = new FakePictureStorage();
const reportRepository = new FakeReportRepository();
const topicRepository = new InMemoryTopicRepository();
const homeSliderRepository = new InMemoryHomeSliderRepository();
const messageTemplateRepository = new InMemoryMessageTemplateRepository();

/** `CustomerInfoDto` with no customer values: store settings only. */
const blankCustomerInfo = {
  Email: null,
  GenderEnabled: true,
  Gender: null,
  FirstNameEnabled: true,
  FirstName: null,
  FirstNameRequired: true,
  LastNameEnabled: true,
  LastName: null,
  LastNameRequired: true,
  DateOfBirthEnabled: true,
  DateOfBirth: null,
  DateOfBirthRequired: false,
  StreetAddressEnabled: true,
  StreetAddressRequired: false,
  StreetAddress: null,
  ZipPostalCodeEnabled: true,
  ZipPostalCodeRequired: false,
  ZipPostalCode: null,
  AreaEnabled: true,
  AreaRequired: false,
  Area: null,
  DistrictEnabled: false,
  DistrictRequired: false,
  DistrictId: null,
  // Published districts from the directory; no cities without a district.
  AvailableDistrict: [
    {
      Disabled: false,
      Group: null,
      Selected: false,
      Text: 'Chattogram',
      Value: '10',
    },
    {
      Disabled: false,
      Group: null,
      Selected: false,
      Text: 'Dhaka',
      Value: '14',
    },
  ],
  CityEnabled: false,
  CityRequired: false,
  CityId: null,
  AvailableCitys: [],
  PhoneEnabled: true,
  PhoneRequired: true,
  Phone: null,
  NewsletterEnabled: true,
  Newsletter: null,
};

/** A filled-in registration / profile form. */
const janeInfo = {
  ...blankCustomerInfo,
  Email: 'jane@example.com',
  Gender: 'F',
  FirstName: 'Jane',
  LastName: 'Doe',
  DateOfBirth: '1995-04-12T00:00:00+06:00',
  StreetAddress: 'House 12, Road 5',
  ZipPostalCode: '1216',
  Area: 'Mirpur 10',
  DistrictId: 0,
  CityId: 0,
  Phone: '+8801700000000',
  Newsletter: true,
};

/**
 * `janeInfo` as stored: district and city are turned off in the store
 * settings, so they are saved as null.
 */
const janeStored = { ...janeInfo, DistrictId: null, CityId: null };

describe('Rs Stationers API (e2e)', () => {
  let app: NestExpressApplication;
  let http: App;
  let jwt: JwtService;

  const DEVICE_ID = 're3324terewq2121';
  const signToken = (customerId: number, expiresInSeconds = 3600): string =>
    jwt.sign(
      {
        CustomerId: customerId,
        exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
      },
      { algorithm: 'HS256' },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, SampleModule],
    })
      .overrideModule(DatabaseModule)
      .useModule(FakeDatabaseModule)
      .overrideProvider(getModelToken(Customer.name))
      .useValue({})
      .overrideProvider(getModelToken(Counter.name))
      .useValue({})
      .overrideProvider(getModelToken(RevokedToken.name))
      .useValue(revokedTokenModel)
      .overrideProvider(CustomerRepository)
      .useValue(customerRepository)
      .overrideProvider(getModelToken(Product.name))
      .useValue({})
      .overrideProvider(getModelToken(Manufacturer.name))
      .useValue({})
      .overrideProvider(getModelToken(ShoppingCartItem.name))
      .useValue({})
      .overrideProvider(ProductRepository)
      .useValue(productRepository)
      .overrideProvider(ManufacturerRepository)
      .useValue(manufacturerRepository)
      .overrideProvider(getModelToken(Category.name))
      .useValue({})
      .overrideProvider(CategoryRepository)
      .useValue(categoryRepository)
      .overrideProvider(ShoppingCartRepository)
      .useValue(shoppingCartRepository)
      .overrideProvider(getModelToken(District.name))
      .useValue({})
      .overrideProvider(getModelToken(City.name))
      .useValue({})
      .overrideProvider(DirectoryRepository)
      .useValue(directoryRepository)
      .overrideProvider(getModelToken(StoreSettingsRecord.name))
      .useValue({})
      .overrideProvider(SettingsRepository)
      .useValue(settingsRepository)
      .overrideProvider(getModelToken(ShippingMethod.name))
      .useValue({})
      .overrideProvider(getModelToken(ShippingRate.name))
      .useValue({})
      .overrideProvider(ShippingMethodRepository)
      .useValue(shippingMethodRepository)
      .overrideProvider(ShippingRateRepository)
      .useValue(shippingRateRepository)
      .overrideProvider(getModelToken(Order.name))
      .useValue({})
      .overrideProvider(OrderRepository)
      .useValue(orderRepository)
      .overrideProvider(getModelToken(Discount.name))
      .useValue({})
      .overrideProvider(getModelToken(DiscountUsage.name))
      .useValue({})
      .overrideProvider(getModelToken(CartState.name))
      .useValue({})
      .overrideProvider(DiscountRepository)
      .useValue(discountRepository)
      .overrideProvider(DiscountUsageRepository)
      .useValue(discountUsageRepository)
      .overrideProvider(CartStateRepository)
      .useValue(cartStateRepository)
      .overrideProvider(getModelToken(RateLimit.name))
      .useValue({})
      .overrideProvider(MongoThrottlerStorage)
      .useValue(throttlerStorage)
      .overrideProvider(getModelToken(QueuedEmail.name))
      .useValue({})
      .overrideProvider(QueuedEmailRepository)
      .useValue(queuedEmailRepository)
      .overrideProvider(EmailSender)
      .useValue(emailSender)
      .overrideProvider(BackgroundWork)
      .useValue(backgroundWork)
      .overrideProvider(IdSequenceService)
      .useValue(idSequences)
      .overrideProvider(getModelToken(ActivityLog.name))
      .useValue({})
      .overrideProvider(ActivityLogRepository)
      .useValue(activityLogRepository)
      .overrideProvider(PictureStorage)
      .useValue(pictureStorage)
      .overrideProvider(ReportRepository)
      .useValue(reportRepository)
      .overrideProvider(getModelToken(Topic.name))
      .useValue({})
      .overrideProvider(TopicRepository)
      .useValue(topicRepository)
      .overrideProvider(getModelToken(HomeSlider.name))
      .useValue({})
      .overrideProvider(HomeSliderRepository)
      .useValue(homeSliderRepository)
      .overrideProvider(getModelToken(MessageTemplateRecord.name))
      .useValue({})
      .overrideProvider(MessageTemplateRepository)
      .useValue(messageTemplateRepository)
      .overrideProvider(getModelToken(MobileDevice.name))
      .useValue({})
      .overrideProvider(getModelToken(FirebaseServiceAccountRecord.name))
      .useValue({})
      .overrideProvider(MobileDeviceRepository)
      // Signing in and out update the device; there are none here.
      .useValue({
        linkCustomer: () => Promise.resolve(),
        unlinkDevice: () => Promise.resolve(),
        unlinkCustomer: () => Promise.resolve(),
      })
      .overrideProvider(DatabaseInfoReader)
      .useValue({
        read: () =>
          Promise.resolve({
            mongoVersion: '8.0.4',
            replicaSet: true,
            collections: [{ name: 'customers', documents: 2 }],
          }),
      })
      .overrideProvider(TransactionRunner)
      .useValue(passThroughTransactions)
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureApp(app);
    app.useLogger(false);
    await app.init();
    http = app.getHttpServer();
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    connection.readyState = 1;
    connection.db.command.mockReset().mockResolvedValue({ ok: 1 });
    customerRepository.clear();
    revokedTokenHashes.clear();
    productRepository.reset();
    manufacturerRepository.reset();
    categoryRepository.reset();
    shoppingCartRepository.clear();
    settingsRepository.clear();
    directoryRepository.clear();
    shippingMethodRepository.clear();
    shippingRateRepository.clear();
    orderRepository.clear();
    discountRepository.clear();
    discountUsageRepository.clear();
    cartStateRepository.clear();
    throttlerStorage.clear();
    queuedEmailRepository.clear();
    emailSender.clear();
    backgroundWork.clear();
    idSequences.clear();
    activityLogRepository.clear();
    topicRepository.clear();
    homeSliderRepository.clear();
    messageTemplateRepository.clear();
    pictureStorage.clear();
    vi.restoreAllMocks();
  });

  describe('GET /api/v1/health', () => {
    it('returns 200 with the success envelope when the database is up', async () => {
      const res = await request(http).get('/api/v1/health').expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual({
        success: true,
        message: 'Rs Stationers API is running',
        data: {
          application: 'Rs Stationers',
          environment: 'test',
          database: 'connected',
        },
        timestamp: expect.any(String) as unknown,
      });
    });

    it('returns 503 when the database is disconnected', async () => {
      connection.readyState = 0;

      const res = await request(http).get('/api/v1/health').expect(503);

      expect(res.body).toEqual({
        success: false,
        message: 'Rs Stationers API is unhealthy',
        statusCode: 503,
        timestamp: expect.any(String) as unknown,
        path: '/api/v1/health',
        errors: ['Database is disconnected'],
      });
    });
  });

  describe('GET /api/v1/home/applandingsettings', () => {
    it('is public and returns the mobile app envelope instead of the standard one', async () => {
      const res = await request(http)
        .get('/api/v1/home/applandingsettings')
        .set('deviceId', DEVICE_ID)
        .expect(200);

      const body = res.body as Record<string, unknown>;
      expect(Object.keys(body)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(body).toMatchObject({
        Message: '',
        ErrorList: [''],
        Data: {
          AndriodForceUpdate: false,
          CurrencyNavSelector: { CurrentCurrencyId: 6 },
          LanguageNavSelector: { CurrentLanguageId: 2, UseImages: false },
        },
      });
      expect(body).not.toHaveProperty('success');
    });

    it('also serves signed-in customers', async () => {
      await request(http)
        .get('/api/v1/home/applandingsettings')
        .set('deviceId', DEVICE_ID)
        .set('Token', await registerCustomer())
        .expect(200);
    });

    it('returns 401 for a Token whose account is gone', async () => {
      await request(http)
        .get('/api/v1/home/applandingsettings')
        .set('deviceId', DEVICE_ID)
        .set('Token', signToken(6039754))
        .expect(401);
    });

    it('returns 400 without a deviceId header', async () => {
      const res = await request(http)
        .get('/api/v1/home/applandingsettings')
        .expect(400);

      expect(res.body).toStrictEqual({
        Data: null,
        Message: 'Invalid request headers',
        ErrorList: ['deviceId header is required'],
      });
    });

    it('returns 401 for an invalid or expired Token', async () => {
      for (const token of ['not-a-jwt', signToken(1, -60)]) {
        const res = await request(http)
          .get('/api/v1/home/applandingsettings')
          .set('deviceId', DEVICE_ID)
          .set('Token', token)
          .expect(401);

        expect(res.body).toStrictEqual({
          Data: null,
          Message: 'Invalid or expired token',
          ErrorList: ['Invalid or expired token'],
        });
      }
    });
  });

  /** Asserts the mobile app's error body: `{ Data: null, Message, ErrorList }`. */
  const expectAppError = (
    body: unknown,
    message: string,
    errors: string[] = [message],
  ) => {
    expect(body).toStrictEqual({
      Data: null,
      Message: message,
      ErrorList: errors,
    });
  };
  const JANE_PASSWORD = 'secret123';
  const register = (data: object) =>
    request(http)
      .post('/api/v1/customer/register')
      .set('deviceId', DEVICE_ID)
      .send({ Data: data });
  /** Registers a customer and returns their token. */
  const registerCustomer = async (
    data: object = { ...janeInfo, Password: JANE_PASSWORD },
  ) => {
    const res = await register(data).expect(200);
    return (res.body as { Data: { Token: string } }).Data.Token;
  };
  const getInfo = (token: string) =>
    request(http)
      .get('/api/v1/customer/info')
      .set('deviceId', DEVICE_ID)
      .set('Token', token);
  const logout = (token?: string) => {
    const req = request(http)
      .get('/api/v1/customer/logout')
      .set('deviceId', DEVICE_ID);
    return token ? req.set('Token', token) : req;
  };

  describe('/api/v1/customer/login', () => {
    const loginForm = {
      Phone: null,
      Otp: null,
      ChoosenEmail: null,
      Email: 'jane@example.com',
      PhoneEnabled: false,
      Password: JANE_PASSWORD,
      RememberMe: false,
    };
    const login = (data: object) =>
      request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send({ Data: data });

    it('GET is public and returns exactly the login form defaults', async () => {
      const res = await request(http)
        .get('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .expect(200);

      expect(JSON.stringify(res.body)).toBe(
        JSON.stringify({
          Data: {
            Phone: null,
            Otp: null,
            ChoosenEmail: null,
            Email: null,
            PhoneEnabled: false,
            Password: null,
            RememberMe: false,
          },
          Message: '',
          ErrorList: [''],
        }),
      );
    });

    it('GET returns 400 in the app format without a deviceId header', async () => {
      const res = await request(http).get('/api/v1/customer/login').expect(400);
      expectAppError(res.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);
    });

    it('POST signs in with the registered email and password', async () => {
      await registerCustomer();

      const res = await login({
        ...loginForm,
        Email: ' JANE@Example.com ',
      }).expect(200);
      const body = res.body as {
        Data: { CustomerInfo: unknown; Token: string };
      };

      expect(Object.keys(body)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(JSON.stringify(body.Data.CustomerInfo)).toBe(
        JSON.stringify(janeStored),
      );
      expect(body).toMatchObject({ Message: '', ErrorList: [''] });
      expect(jwt.verify<{ CustomerId: number }>(body.Data.Token)).toMatchObject(
        { CustomerId: 1 },
      );
      await getInfo(body.Data.Token).expect(200);
    });

    it('POST returns the same 401 for a wrong password and an unknown email', async () => {
      await registerCustomer();

      for (const change of [
        { Password: 'wrong-password' },
        { Email: 'nobody@example.com' },
      ]) {
        const res = await login({ ...loginForm, ...change }).expect(401);
        expectAppError(res.body, 'Invalid email or password');
      }
    });

    it('POST locks sign-in after 5 wrong passwords, even with the right one', async () => {
      await registerCustomer();

      for (let attempt = 1; attempt <= 5; attempt++) {
        await login({ ...loginForm, Password: 'wrong-password' }).expect(401);
      }
      const res = await login(loginForm).expect(429);
      expectAppError(
        res.body,
        'Too many failed sign-in attempts. Try again later.',
      );
      // Locked for 15 minutes from the fifth wrong password.
      const retryAfter = Number(res.headers['retry-after']);
      expect(retryAfter).toBeGreaterThan(895);
      expect(retryAfter).toBeLessThanOrEqual(900);
    });

    it('POST signs tokens with the token version, and rejects older ones', async () => {
      await registerCustomer();

      const res = await login(loginForm).expect(200);
      const token = (res.body as { Data: { Token: string } }).Data.Token;
      expect(jwt.verify<{ pv: number }>(token)).toMatchObject({ pv: 0 });
      // Tokens without a version count as version 0.
      await getInfo(signToken(1)).expect(200);

      const older = jwt.sign(
        {
          CustomerId: 1,
          pv: 1,
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        { algorithm: 'HS256' },
      );
      expectAppError(
        (await getInfo(older).expect(401)).body,
        'Invalid or expired token',
      );
    });

    it('POST rejects phone sign-in', async () => {
      const res = await login({
        ...loginForm,
        PhoneEnabled: true,
        Phone: '+8801700000000',
      }).expect(400);
      expectAppError(res.body, 'Phone sign-in is not available', [
        'Sign in with your email and password',
      ]);
    });

    it('POST requires an email and a password', async () => {
      const allNull = Object.fromEntries(
        Object.keys(loginForm).map((key) => [key, null]),
      );

      const res = await login(allNull).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.Email is required',
        'Data.Password is required',
      ]);
    });

    it.each([
      ['without Data', {}, 'Data must be an object'],
      [
        'with a missing property',
        { Data: { ...loginForm, Password: undefined } },
        'Data.Password must be a string',
      ],
      [
        'with a wrong type',
        { Data: { ...loginForm, RememberMe: 'yes' } },
        'Data.RememberMe must be a boolean value',
      ],
      [
        'with an unknown property',
        { Data: { ...loginForm, IsAdmin: true } },
        'Data.property IsAdmin should not exist',
      ],
    ])('POST returns 400 in the app format %s', async (_case, body, error) => {
      const res = await request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send(body)
        .expect(400);

      expect(res.body).toMatchObject({
        Data: null,
        Message: 'Validation failed',
      });
      expect((res.body as { ErrorList: string[] }).ErrorList).toContain(error);
    });
  });

  describe('/api/v1/customer/register', () => {
    it('GET is public and returns the empty registration form with Password', async () => {
      const res = await request(http)
        .get('/api/v1/customer/register')
        .set('deviceId', DEVICE_ID)
        .expect(200);

      const { Email, ...rest } = blankCustomerInfo;
      expect(JSON.stringify(res.body)).toBe(
        JSON.stringify({
          Data: { Email, Password: null, ...rest },
          Message: '',
          ErrorList: [''],
        }),
      );
    });

    it('GET returns 400 without a deviceId header', async () => {
      await request(http).get('/api/v1/customer/register').expect(400);
    });

    it('POST saves the normalized customer and returns the profile and a working token', async () => {
      const res = await register({
        ...janeInfo,
        Email: ' Jane@Example.COM ',
        FirstName: '  Jane ',
        Phone: '+880 1700-000000',
        Password: JANE_PASSWORD,
      }).expect(200);
      const body = res.body as {
        Data: { CustomerInfo: unknown; Token: string };
      };

      expect(Object.keys(body)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(JSON.stringify(body.Data.CustomerInfo)).toBe(
        JSON.stringify(janeStored),
      );
      expect(JSON.stringify(body)).not.toContain(JANE_PASSWORD);
      expect(body).toMatchObject({ Message: '', ErrorList: [''] });
      expect(jwt.verify<{ CustomerId: number }>(body.Data.Token)).toMatchObject(
        { CustomerId: 1 },
      );

      const info = await getInfo(body.Data.Token).expect(200);
      expect((info.body as { Data: unknown }).Data).toEqual(janeStored);
    });

    it('POST ignores the store settings the client sends back', async () => {
      const res = await register({
        ...janeInfo,
        Password: JANE_PASSWORD,
        FirstNameRequired: false,
        DistrictEnabled: true,
        AvailableDistrict: [],
      }).expect(200);

      expect(
        (res.body as { Data: { CustomerInfo: unknown } }).Data.CustomerInfo,
      ).toEqual(janeStored);
    });

    it('POST gives each customer a new id', async () => {
      await registerCustomer();
      const token = await registerCustomer({
        ...janeInfo,
        Email: 'sam@example.com',
        Phone: '+8801800000000',
        Password: JANE_PASSWORD,
      });

      expect(jwt.verify<{ CustomerId: number }>(token).CustomerId).toBe(2);
    });

    it('POST needs only the email, the names, the phone and a password', async () => {
      const allNull = Object.fromEntries(
        Object.keys(blankCustomerInfo).map((key) => [key, null]),
      );
      const required = {
        Email: 'min@example.com',
        FirstName: 'Min',
        LastName: 'Akter',
        Phone: '+8801900000000',
      };

      const res = await register({
        ...allNull,
        ...required,
        Password: JANE_PASSWORD,
      }).expect(200);
      expect(
        (res.body as { Data: { CustomerInfo: unknown } }).Data.CustomerInfo,
      ).toEqual({ ...blankCustomerInfo, ...required });
    });

    it('POST rejects a blank form, naming every required field', async () => {
      const res = await register({
        ...blankCustomerInfo,
        Email: '  ',
        FirstName: ' ',
        Password: JANE_PASSWORD,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.Email is required',
        'Data.FirstName is required',
        'Data.LastName is required',
        'Data.Phone is required',
      ]);
    });

    it('POST reports every invalid value at once', async () => {
      const res = await register({
        ...janeInfo,
        Email: 'not-an-email',
        Phone: '12ab',
        DateOfBirth: '2999-01-01',
        Password: JANE_PASSWORD,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.Email must be an email',
        'Data.Phone must be 7 to 15 digits, optionally starting with +',
        'Data.DateOfBirth must not be in the future',
      ]);
    });

    it.each([
      [
        'email, in another case',
        { Email: 'JANE@example.com' },
        'Email is already registered',
      ],
      [
        'phone, formatted differently',
        { Email: 'other@example.com', Phone: '+880 (1700) 000-000' },
        'Phone is already registered',
      ],
    ])(
      'POST returns 409 when the %s is already registered',
      async (_field, change, message) => {
        await registerCustomer();

        const res = await register({
          ...janeInfo,
          Password: JANE_PASSWORD,
          ...change,
        }).expect(409);
        expectAppError(res.body, message, [`${message} to another customer`]);
      },
    );

    it.each([
      ['without Data', {}, 'Data must be an object'],
      [
        'without a password',
        { Data: { ...janeInfo } },
        'Data.Password must be a string',
      ],
      [
        'with a null password',
        { Data: { ...janeInfo, Password: null } },
        'Data.Password must be a string',
      ],
      [
        'with a short password',
        { Data: { ...janeInfo, Password: '12345' } },
        'Data.Password must be longer than or equal to 6 characters',
      ],
      [
        'with a missing property',
        {
          Data: { ...janeInfo, FirstName: undefined, Password: JANE_PASSWORD },
        },
        'Data.FirstName must be a string',
      ],
      [
        'with a wrong type',
        { Data: { ...janeInfo, DistrictId: 'x', Password: JANE_PASSWORD } },
        'Data.DistrictId must be an integer number',
      ],
      [
        'with an invalid list item',
        {
          Data: {
            ...janeInfo,
            Password: JANE_PASSWORD,
            AvailableCitys: [
              {
                Disabled: false,
                Group: null,
                Selected: 'yes',
                Text: 'Mirpur',
                Value: '6',
              },
            ],
          },
        },
        'Data.AvailableCitys.0.Selected must be a boolean value',
      ],
      [
        'with an unknown property',
        { Data: { ...janeInfo, Password: JANE_PASSWORD, Username: '' } },
        'Data.property Username should not exist',
      ],
    ])('POST returns 400 in the app format %s', async (_case, body, error) => {
      const res = await request(http)
        .post('/api/v1/customer/register')
        .set('deviceId', DEVICE_ID)
        .send(body)
        .expect(400);

      expect(res.body).toMatchObject({ Data: null });
      expect((res.body as { ErrorList: string[] }).ErrorList).toContain(error);
    });

    it('POST returns 400 without a deviceId header', async () => {
      await request(http)
        .post('/api/v1/customer/register')
        .send({ Data: { ...janeInfo, Password: JANE_PASSWORD } })
        .expect(400);
    });
  });

  describe('/api/v1/customer/info', () => {
    const postInfo = (token: string, data: object) =>
      request(http)
        .post('/api/v1/customer/info')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send({ Data: data });

    it('GET returns exactly the saved profile of the signed-in customer', async () => {
      const token = await registerCustomer();

      const res = await getInfo(token).expect(200);
      expect(JSON.stringify(res.body)).toBe(
        JSON.stringify({ Data: janeStored, Message: '', ErrorList: [''] }),
      );
    });

    it("GET returns each customer's own profile", async () => {
      await registerCustomer();
      const samToken = await registerCustomer({
        ...janeInfo,
        Email: 'sam@example.com',
        FirstName: 'Sam',
        Phone: '+8801800000000',
        Password: JANE_PASSWORD,
      });

      const res = await getInfo(samToken).expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Email: 'sam@example.com',
          FirstName: 'Sam',
          Phone: '+8801800000000',
        },
      });
    });

    it('POST saves the profile, and GET then returns it', async () => {
      const token = await registerCustomer();
      const updated = {
        ...janeStored,
        FirstName: 'Janet',
        Area: 'Uttara',
        Newsletter: false,
        DateOfBirth: null,
      };

      const res = await postInfo(token, updated).expect(200);
      expect(JSON.stringify(res.body)).toBe(
        JSON.stringify({
          Data: updated,
          Message: 'Customer Info updated successfully',
          ErrorList: [''],
        }),
      );

      const after = await getInfo(token).expect(200);
      expect((after.body as { Data: unknown }).Data).toEqual(updated);
    });

    it('POST refuses to clear the names or the phone, and keeps the profile', async () => {
      const token = await registerCustomer();

      const res = await postInfo(token, {
        ...janeStored,
        FirstName: '',
        LastName: null,
        Phone: ' ',
        StreetAddress: null,
        ZipPostalCode: null,
        Area: null,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.FirstName is required',
        'Data.LastName is required',
        'Data.Phone is required',
      ]);

      const info = await getInfo(token).expect(200);
      expect((info.body as { Data: unknown }).Data).toEqual(janeStored);
    });

    it('POST keeps the store settings, whatever the client sends', async () => {
      const token = await registerCustomer();

      const res = await postInfo(token, {
        ...janeInfo,
        PhoneRequired: false,
        AvailableCitys: [],
      }).expect(200);
      expect((res.body as { Data: unknown }).Data).toEqual(janeStored);
    });

    it("POST returns 409 for another customer's email, but accepts the customer's own", async () => {
      await registerCustomer();
      const samToken = await registerCustomer({
        ...janeInfo,
        Email: 'sam@example.com',
        Phone: '+8801800000000',
        Password: JANE_PASSWORD,
      });

      const res = await postInfo(samToken, {
        ...janeInfo,
        Phone: '+8801800000000',
        Password: JANE_PASSWORD,
      }).expect(409);
      expectAppError(res.body, 'Email is already registered', [
        'Email is already registered to another customer',
      ]);
      await postInfo(samToken, {
        ...janeInfo,
        Email: 'sam@example.com',
        Phone: '+8801800000000',
        FirstName: 'Sam',
      }).expect(200);
    });

    it('POST changes the email only with the current password, and tells the old address', async () => {
      const token = await registerCustomer();
      const moved = { ...janeInfo, Email: 'jane.doe@example.com' };

      let res = await postInfo(token, moved).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.Password is required to change the email',
      ]);
      res = await postInfo(token, { ...moved, Password: 'not-it' }).expect(400);
      expectAppError(res.body, 'The password is incorrect', [
        'Data.Password does not match your current password',
      ]);
      // A password sent without an email change is not checked.
      await postInfo(token, { ...janeInfo, Password: 'not-it' }).expect(200);
      expect(queuedEmailRepository.emails).toHaveLength(0);

      res = await postInfo(token, { ...moved, Password: JANE_PASSWORD }).expect(
        200,
      );
      expect(res.body).toMatchObject({
        Data: { Email: 'jane.doe@example.com' },
        Message: 'Customer Info updated successfully',
      });
      // The device that made the change stays signed in.
      await getInfo(token).expect(200);
      expect(queuedEmailRepository.emails).toStrictEqual([
        expect.objectContaining({
          template: 'Customer.EmailChangedNotification',
          to: 'jane@example.com',
          subject: 'Your Rs Stationers sign-in email was changed',
          customerId: 1,
        }),
      ]);
      expect(queuedEmailRepository.emails[0].text).not.toContain(
        'jane.doe@example.com',
      );
      await backgroundWork.runAll();
      expect(emailSender.sent.map(({ to }) => to)).toEqual([
        'jane@example.com',
      ]);

      await signIn(JANE_PASSWORD).expect(401);
      await signIn(JANE_PASSWORD, 'jane.doe@example.com').expect(200);
    });

    it('POST counts a wrong password for an email change as a failed sign-in', async () => {
      const token = await registerCustomer();
      const moved = {
        ...janeInfo,
        Email: 'jane.doe@example.com',
        Password: 'not-it',
      };

      for (let i = 0; i < 5; i++) await postInfo(token, moved).expect(400);
      const res = await postInfo(token, {
        ...moved,
        Password: JANE_PASSWORD,
      }).expect(429);
      expect(res.headers['retry-after']).toBe('900');
      expectAppError(
        res.body,
        'Too many failed sign-in attempts. Try again later.',
      );
      await signIn(JANE_PASSWORD).expect(429);
    });

    it('POST rejects removing the email', async () => {
      const token = await registerCustomer();

      const res = await postInfo(token, { ...janeInfo, Email: null }).expect(
        400,
      );
      expectAppError(res.body, 'Validation failed', ['Data.Email is required']);
    });

    it.each(['get', 'post'] as const)(
      '%s returns 401 when the customer in the token does not exist',
      async (method) => {
        const token = signToken(999);
        const res = await (
          method === 'get' ? getInfo(token) : postInfo(token, janeInfo)
        ).expect(401);

        expectAppError(res.body, 'Invalid or expired token');
      },
    );

    it.each(['get', 'post'] as const)(
      "%s returns 401 for a token issued before the customer's account existed",
      async (method) => {
        const staleToken = signToken(1);
        await registerCustomer();
        customerRepository.setCreatedAt(1, new Date(Date.now() + 60_000));

        const res = await (
          method === 'get'
            ? getInfo(staleToken)
            : postInfo(staleToken, janeInfo)
        ).expect(401);
        expectAppError(res.body, 'Invalid or expired token');
      },
    );

    it.each(['get', 'post'] as const)(
      '%s returns 401 in the app format without a valid Token',
      async (method) => {
        for (const token of [undefined, 'not-a-jwt', signToken(1, -60)]) {
          const req = request(http)
            [method]('/api/v1/customer/info')
            .set('deviceId', DEVICE_ID);
          if (token) req.set('Token', token);
          if (method === 'post') req.send({ Data: janeInfo });

          const res = await req.expect(401);
          expect(res.body).toMatchObject({ Data: null });
          expect(res.body).not.toHaveProperty('success');
        }
      },
    );

    it('returns 400 without a deviceId header', async () => {
      const token = await registerCustomer();
      await request(http)
        .get('/api/v1/customer/info')
        .set('Token', token)
        .expect(400);
    });

    it.each([
      ['without Data', {}, 'Data must be an object'],
      [
        'with a wrong type',
        { Data: { ...janeInfo, CityId: 1.5 } },
        'Data.CityId must be an integer number',
      ],
      [
        'with an unknown property',
        { Data: { ...janeInfo, Token: 'x' } },
        'Data.property Token should not exist',
      ],
    ])('POST returns 400 %s', async (_case, body, error) => {
      const token = await registerCustomer();
      const res = await request(http)
        .post('/api/v1/customer/info')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send(body)
        .expect(400);

      expect((res.body as { ErrorList: string[] }).ErrorList).toContain(error);
    });
  });

  describe('GET /api/v1/customer/logout', () => {
    it('signs the token out: it no longer works, and signing out again is fine', async () => {
      const token = await registerCustomer();

      const res = await logout(token).expect(200);
      expect(res.body).toStrictEqual({ Message: '', ErrorList: [''] });

      const info = await getInfo(token).expect(401);
      expectAppError(info.body, 'Invalid or expired token');
      await logout(token).expect(200);
    });

    it('leaves other tokens of the same customer signed in', async () => {
      const token = await registerCustomer();
      const other = signToken(1);

      await logout(token).expect(200);
      await getInfo(other).expect(200);
    });

    it('succeeds without a token, or with an invalid or expired one', async () => {
      for (const token of [undefined, 'not-a-jwt', signToken(1, -60)]) {
        const res = await logout(token).expect(200);
        expect(res.body).toStrictEqual({ Message: '', ErrorList: [''] });
      }
      expect(revokedTokenHashes.size).toBe(0);
    });

    it('returns 400 in the app format without a deviceId header', async () => {
      const res = await request(http)
        .get('/api/v1/customer/logout')
        .set('Token', signToken(6039754))
        .expect(400);
      expectAppError(res.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);
    });
  });

  /** Signs in through the API; resolves to the response. */
  const signIn = (password: string, email = 'jane@example.com') =>
    request(http)
      .post('/api/v1/customer/login')
      .set('deviceId', DEVICE_ID)
      .send({
        Data: {
          Phone: null,
          Otp: null,
          ChoosenEmail: null,
          Email: email,
          PhoneEnabled: false,
          Password: password,
          RememberMe: false,
        },
      });
  /** Registers Sam, the second customer (id 2), and returns his token. */
  const registerSam = () =>
    registerCustomer({
      ...janeInfo,
      Email: 'sam@example.com',
      FirstName: 'Sam',
      Phone: '+8801800000000',
      Password: JANE_PASSWORD,
    });
  const addressBook = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    token?: string,
    data?: object,
  ) => {
    const req = request(http)
      [method](`/api/v1/customer/addresses${path}`)
      .set('deviceId', DEVICE_ID);
    if (token) req.set('Token', token);
    return data === undefined ? req : req.send({ Data: data });
  };
  const homeAddress = {
    AddressType: 1,
    FullName: ' Jane Doe ',
    Email: null,
    Phone: '+880 1700-000000',
    CountryId: 19,
    DistrictId: 14,
    AreaId: 6,
    StreetAddress: 'House 12, Road 5',
    ZipPostalCode: '1216',
  };
  const homeSaved = {
    Id: 1,
    IsDefaultAddress: true,
    AddressType: 1,
    FullName: 'Jane Doe',
    Email: null,
    Phone: '+8801700000000',
    CountryId: 19,
    CountryName: 'Bangladesh',
    DistrictId: 14,
    DistrictName: 'Dhaka',
    AreaId: 6,
    AreaName: 'Mirpur',
    StreetAddress: 'House 12, Road 5',
    ZipPostalCode: '1216',
  };

  describe('address forms', () => {
    const get = (path: string) =>
      request(http).get(`/api/v1${path}`).set('deviceId', DEVICE_ID);
    const texts = (options: { Text: string }[]) => options.map((o) => o.Text);

    it('gives guests a blank form with countries and districts', async () => {
      const res = await get('/directory/addressform').expect(200);
      const { Data } = res.body as {
        Data: {
          AvailableCountries: { Text: string }[];
          AvailableDistricts: { Text: string }[];
          AvailableAreas: { Text: string }[];
        };
      };

      expect(Data).toMatchObject({
        Id: 0,
        AddressType: 1,
        FullName: null,
        DistrictId: null,
        CountryId: 19,
        EnableCountry: true,
        PhoneRequired: true,
      });
      expect(texts(Data.AvailableCountries)).toEqual([
        'Select Country',
        'Bangladesh',
      ]);
      expect(texts(Data.AvailableDistricts)).toEqual(
        expect.arrayContaining(['Select District', 'Dhaka']),
      );
      expect(texts(Data.AvailableAreas)).toEqual(['Select Area']);
    });

    it('gives the areas of a district', async () => {
      const areas = async (districtId: number) => {
        const res = await get(
          `/district/getareasbydistrictid?districtId=${districtId}`,
        ).expect(200);
        const { Data } = res.body as {
          Data: { AvailableAreas: { Text: string }[] };
        };
        return texts(Data.AvailableAreas);
      };

      expect(await areas(14)).toEqual(
        expect.arrayContaining(['Select Area', 'Mirpur', 'Gulshan']),
      );
      expect((await areas(14))[0]).toBe('Select Area');
      expect(await areas(10)).toEqual(['Select Area']);
      expect(await areas(0)).toEqual(['Select Area']);
      await get('/district/getareasbydistrictid?districtId=99').expect(404);
      for (const query of ['', '?districtId=abc', '?districtId=-1']) {
        const res = await get(`/district/getareasbydistrictid${query}`).expect(
          400,
        );
        expect(res.body).toMatchObject({ Message: 'Validation failed' });
      }
    });
  });

  describe('/api/v1/customer/addresses', () => {
    /** A district without areas: no area needed. */
    const officeAddress = {
      AddressType: 2,
      FullName: 'Jane Doe',
      Email: 'JANE@work.example.com',
      Phone: '01800000000',
      DistrictId: 10,
      StreetAddress: 'Agrabad 4',
    };
    const officeSaved = {
      Id: 2,
      IsDefaultAddress: false,
      AddressType: 2,
      FullName: 'Jane Doe',
      Email: 'jane@work.example.com',
      Phone: '01800000000',
      DistrictId: 10,
      DistrictName: 'Chattogram',
      AreaId: null,
      AreaName: null,
      StreetAddress: 'Agrabad 4',
      ZipPostalCode: null,
    };
    const book = (Addresses: object[], Message = '') => ({
      Data: { Addresses, MaxAddresses: 10 },
      Message,
      ErrorList: [''],
    });
    interface Option {
      Selected: boolean;
      Text: string;
      Value: string;
    }
    interface Model {
      [key: string]: unknown;
      Id: number;
      IsDefaultAddress: boolean;
      AvailableCountries: Option[];
      AvailableDistricts: Option[];
      AvailableAreas: Option[];
    }
    const modelOf = (res: { body: unknown }) =>
      (res.body as { Data: Model }).Data;
    const modelsOf = (res: { body: unknown }) =>
      (res.body as { Data: { Addresses: Model[] } }).Data.Addresses;
    const selected = (options: Option[]) =>
      options.filter((o) => o.Selected).map((o) => o.Text);
    const saveSettings = (change: object) =>
      settingsRepository.saveSettings(change);

    it('adds, lists, gets, edits and deletes addresses, never reusing an id', async () => {
      const token = await registerCustomer();

      let res = await addressBook('get', '', token).expect(200);
      expect(res.body).toStrictEqual(book([]));

      res = await addressBook('post', '', token, homeAddress).expect(200);
      expect(res.body).toMatchObject({
        Data: homeSaved,
        Message: 'The address has been added',
        ErrorList: [''],
      });
      res = await addressBook('post', '', token, officeAddress).expect(200);
      expect(res.body).toMatchObject({
        Data: officeSaved,
        Message: 'The address has been added',
        ErrorList: [''],
      });

      res = await addressBook('get', '', token).expect(200);
      expect(res.body).toMatchObject(book([homeSaved, officeSaved]));
      res = await addressBook('get', '/1', token).expect(200);
      expect(res.body).toMatchObject({
        Data: homeSaved,
        Message: '',
        ErrorList: [''],
      });

      res = await addressBook('put', '/1', token, {
        ...homeAddress,
        AreaId: 4,
      }).expect(200);
      const edited = {
        ...homeSaved,
        AreaId: 4,
        AreaName: 'Gulshan',
      };
      expect(res.body).toMatchObject({
        Data: edited,
        Message: 'The address has been updated',
        ErrorList: [''],
      });

      res = await addressBook('delete', '/2', token).expect(200);
      expect(res.body).toMatchObject(
        book([edited], 'The address has been deleted'),
      );
      expect(modelsOf(res)).toHaveLength(1);

      res = await addressBook('post', '', token, officeAddress).expect(200);
      expect(res.body).toMatchObject({ Data: { Id: 3 } });
    });

    it('returns the whole model, with its lists and flags', async () => {
      const token = await registerCustomer();

      const added = await addressBook('post', '', token, homeAddress).expect(
        200,
      );
      const model = modelOf(added);
      expect(Object.keys(model).sort()).toEqual(
        [
          'Id',
          'IsDefaultAddress',
          'AddressType',
          'FullName',
          'Email',
          'EmailEnabled',
          'EmailRequired',
          'Phone',
          'PhoneEnabled',
          'PhoneRequired',
          'CountryId',
          'CountryName',
          'EnableCountry',
          'AvailableCountries',
          'DistrictId',
          'DistrictName',
          'AvailableDistricts',
          'AreaId',
          'AreaName',
          'AvailableAreas',
          'StreetAddress',
          'StreetAddressRequired',
          'ZipPostalCode',
          'ZipPostalCodeEnabled',
          'ZipPostalCodeRequired',
        ].sort(),
      );
      expect(selected(model.AvailableCountries)).toEqual(['Bangladesh']);
      expect(selected(model.AvailableDistricts)).toEqual(['Dhaka']);
      expect(selected(model.AvailableAreas)).toEqual(['Mirpur']);
      expect(model.AvailableAreas[0]).toMatchObject({
        Text: 'Select Area',
        Value: '0',
      });

      const fetched = await addressBook('get', '/1', token).expect(200);
      expect(modelOf(fetched)).toStrictEqual(model);

      // Posting the model back unchanged changes nothing.
      const put = await addressBook('put', '/1', token, model).expect(200);
      expect(modelOf(put)).toStrictEqual(model);
      const copy = await addressBook('post', '', token, model).expect(200);
      expect(modelOf(copy)).toMatchObject({ Id: 2, FullName: 'Jane Doe' });
    });

    it('saves each address type and keeps one default', async () => {
      const token = await registerCustomer();
      for (const AddressType of [1, 2, 3]) {
        const res = await addressBook('post', '', token, {
          ...homeAddress,
          AddressType,
        }).expect(200);
        expect(modelOf(res)).toMatchObject({ AddressType });
      }
      const defaults = async () =>
        modelsOf(await addressBook('get', '', token).expect(200))
          .filter((a) => a.IsDefaultAddress)
          .map((a) => a.Id);

      expect(await defaults()).toEqual([1]);
      await addressBook('put', '/2', token, {
        ...homeAddress,
        IsDefaultAddress: true,
      }).expect(200);
      expect(await defaults()).toEqual([2]);
      // False keeps the default.
      await addressBook('put', '/2', token, {
        ...homeAddress,
        IsDefaultAddress: false,
      }).expect(200);
      expect(await defaults()).toEqual([2]);
      const added = await addressBook('post', '', token, {
        ...homeAddress,
        IsDefaultAddress: true,
      }).expect(200);
      expect(modelOf(added)).toMatchObject({ IsDefaultAddress: true });
      expect(await defaults()).toEqual([4]);
      await addressBook('delete', '/4', token).expect(200);
      expect(await defaults()).toEqual([1]);
    });

    it('refuses a bad edit and keeps the saved address', async () => {
      const token = await registerCustomer();
      await addressBook('post', '', token, homeAddress).expect(200);

      for (const [change, error] of [
        [
          { AddressType: 4 },
          'Data.AddressType must be 1 (Home), 2 (Office) or 3 (Other)',
        ],
        [{ Email: 'nope' }, 'Data.Email must be an email'],
        [{ DistrictId: 0 }, 'Data.DistrictId is required'],
        [{ DistrictId: 99 }, 'Data.DistrictId must be a published district'],
        [{ AreaId: 0 }, 'Data.AreaId is required'],
        [
          { AreaId: 11 },
          'Data.AreaId must be a published area of the district',
        ],
        [{ CountryId: 1 }, 'Data.CountryId must be 19'],
        // Moving to another district needs one of its areas.
        [
          { DistrictId: 10 },
          'Data.AreaId must be a published area of the district',
        ],
      ] as const) {
        const res = await addressBook('put', '/1', token, {
          ...homeAddress,
          ...change,
        }).expect(400);
        expectAppError(res.body, 'Validation failed', [error]);
      }
      const unknown = await addressBook('put', '/1', token, {
        ...homeAddress,
        FirstName: 'Jane',
      }).expect(400);
      expectAppError(unknown.body, 'Validation failed', [
        'Data.property FirstName should not exist',
      ]);

      const res = await addressBook('get', '/1', token).expect(200);
      expect(modelOf(res)).toMatchObject(homeSaved);
    });

    it('follows the address settings', async () => {
      const token = await registerCustomer();
      await addressBook('post', '', token, homeAddress).expect(200);
      await saveSettings({
        addressEmailRequired: true,
        addressPhoneEnabled: false,
        addressMaxPerCustomer: 1,
      });

      const edit = await addressBook('put', '/1', token, homeAddress).expect(
        400,
      );
      expectAppError(edit.body, 'Validation failed', [
        'Data.Email is required',
      ]);
      const saved = await addressBook('put', '/1', token, {
        ...homeAddress,
        Email: 'jane@example.com',
      }).expect(200);
      expect(modelOf(saved)).toMatchObject({
        Phone: null,
        PhoneEnabled: false,
        PhoneRequired: false,
        EmailRequired: true,
      });
      const full = await addressBook('post', '', token, homeAddress).expect(
        400,
      );
      expectAppError(full.body, 'Your address book is full', [
        'You can keep at most 1 addresses. Delete one to add another.',
      ]);
    });

    it("keeps each customer's address book to themselves", async () => {
      const janeToken = await registerCustomer();
      await addressBook('post', '', janeToken, homeAddress).expect(200);
      const samToken = await registerSam();

      const res = await addressBook('get', '', samToken).expect(200);
      expect(res.body).toStrictEqual(book([]));
      for (const [method, data] of [
        ['get', undefined],
        ['put', homeAddress],
        ['delete', undefined],
      ] as const) {
        const notFound = await addressBook(method, '/1', samToken, data).expect(
          404,
        );
        expectAppError(notFound.body, 'Address not found', [
          'There is no address 1 in your address book',
        ]);
      }
      await addressBook('get', '/1', janeToken).expect(200);
    });

    it('rejects an invalid address, listing every problem', async () => {
      const token = await registerCustomer();

      const res = await addressBook('post', '', token, {
        FullName: '  ',
        Phone: '12',
        DistrictId: 14,
        AreaId: 11,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.FullName is required',
        'Data.Phone must be 7 to 15 digits, optionally starting with +',
        'Data.AreaId must be a published area of the district',
        'Data.StreetAddress is required',
      ]);

      const missingCity = await addressBook('post', '', token, {
        ...homeAddress,
        AreaId: null,
      }).expect(400);
      expectAppError(missingCity.body, 'Validation failed', [
        'Data.AreaId is required',
      ]);

      const typed = await addressBook('post', '', token, {
        ...homeAddress,
        DistrictId: 'Dhaka',
        Nickname: 'Home',
      }).expect(400);
      expect((typed.body as { ErrorList: string[] }).ErrorList).toEqual(
        expect.arrayContaining([
          'Data.property Nickname should not exist',
          'Data.DistrictId must be an integer number',
        ]),
      );

      await addressBook('get', '/abc', token).expect(400);
      const list = await addressBook('get', '', token).expect(200);
      expect(list.body).toStrictEqual(book([]));
    });

    it('holds at most 10 addresses', async () => {
      const token = await registerCustomer();
      for (let i = 0; i < 10; i++) {
        await addressBook('post', '', token, homeAddress).expect(200);
      }

      const res = await addressBook('post', '', token, homeAddress).expect(400);
      expectAppError(res.body, 'Your address book is full', [
        'You can keep at most 10 addresses. Delete one to add another.',
      ]);

      await addressBook('delete', '/4', token).expect(200);
      const added = await addressBook('post', '', token, homeAddress).expect(
        200,
      );
      expect(added.body).toMatchObject({ Data: { Id: 11 } });
    });

    it('requires a valid Token', async () => {
      const res = await addressBook('get', '').expect(401);
      expect(res.body).toMatchObject({ Data: null });
      await addressBook('post', '', signToken(1), homeAddress).expect(401);
    });
  });

  describe('POST /api/v1/customer/changepassword', () => {
    const NEW_PASSWORD = 'n3w-secret';
    const changePassword = (token: string, data: object) =>
      request(http)
        .post('/api/v1/customer/changepassword')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send({ Data: data });
    const change = {
      OldPassword: JANE_PASSWORD,
      NewPassword: NEW_PASSWORD,
      ConfirmNewPassword: NEW_PASSWORD,
    };

    it('changes the password, signs out every earlier token and returns a new one', async () => {
      const token = await registerCustomer();
      // Another device, signed in half a minute before the change.
      customerRepository.setCreatedAt(1, new Date(Date.now() - 60_000));
      const nowSeconds = Math.floor(Date.now() / 1000);
      const otherDevice = jwt.sign(
        { CustomerId: 1, iat: nowSeconds - 30, exp: nowSeconds + 3600 },
        { algorithm: 'HS256' },
      );
      await getInfo(otherDevice).expect(200);

      const res = await changePassword(token, change).expect(200);
      expect(res.body).toStrictEqual({
        Data: { Token: expect.any(String) as unknown },
        Message: 'Password was changed',
        ErrorList: [''],
      });
      const newToken = (res.body as { Data: { Token: string } }).Data.Token;

      for (const stale of [token, otherDevice]) {
        const info = await getInfo(stale).expect(401);
        expectAppError(info.body, 'Invalid or expired token');
      }
      await getInfo(newToken).expect(200);

      await signIn(JANE_PASSWORD).expect(401);
      await signIn(NEW_PASSWORD).expect(200);
    });

    it('rejects a wrong old password, and locks after 5', async () => {
      const token = await registerCustomer();
      const wrong = { ...change, OldPassword: 'not-my-password' };

      for (let i = 0; i < 5; i++) {
        const res = await changePassword(token, wrong).expect(400);
        expectAppError(res.body, 'The old password is incorrect', [
          'Data.OldPassword does not match your current password',
        ]);
      }
      const locked = await changePassword(token, change).expect(429);
      expectAppError(
        locked.body,
        'Too many failed sign-in attempts. Try again later.',
      );
      await signIn(JANE_PASSWORD).expect(429);
      await getInfo(token).expect(200);
    });

    it('requires a confirmed new password of 6 characters or more that differs from the old one', async () => {
      const token = await registerCustomer();

      let res = await changePassword(token, {
        ...change,
        NewPassword: '12345',
      }).expect(400);
      expect((res.body as { ErrorList: string[] }).ErrorList).toContain(
        'Data.NewPassword must be longer than or equal to 6 characters',
      );

      res = await changePassword(token, {
        OldPassword: JANE_PASSWORD,
        NewPassword: JANE_PASSWORD,
        ConfirmNewPassword: 'something-else',
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.ConfirmNewPassword must match Data.NewPassword',
        'Data.NewPassword must differ from Data.OldPassword',
      ]);

      await signIn(JANE_PASSWORD).expect(200);
    });

    it('requires a valid Token', async () => {
      await request(http)
        .post('/api/v1/customer/changepassword')
        .set('deviceId', DEVICE_ID)
        .send({ Data: change })
        .expect(401);
    });
  });

  describe('/api/v1/customer/passwordrecovery', () => {
    const NEW_PASSWORD = 'n3w-secret';
    const SENT =
      'If an account uses this email, a link to reset its password is on its way';
    const INVALID_LINK = 'The password recovery link is invalid or has expired';
    const recovery = (path: '' | '/check' | '/confirm', data: object) =>
      request(http)
        .post(`/api/v1/customer/passwordrecovery${path}`)
        .set('deviceId', DEVICE_ID)
        .send({ Data: data });
    /** The token in the link of the latest recovery email sent. */
    const linkToken = () => {
      const email = emailSender.sent.at(-1)!;
      return /passwordrecovery\/confirm\?token=([A-Za-z0-9_-]{43})/.exec(
        email.text,
      )![1];
    };

    it('emails a link that sets a new password once, signing out every earlier token', async () => {
      await registerCustomer();
      // Signed in on another device a minute ago; then locked out.
      customerRepository.setCreatedAt(1, new Date(Date.now() - 120_000));
      const nowSeconds = Math.floor(Date.now() / 1000);
      const otherDevice = jwt.sign(
        { CustomerId: 1, iat: nowSeconds - 60, exp: nowSeconds + 3600 },
        { algorithm: 'HS256' },
      );
      await getInfo(otherDevice).expect(200);
      for (let i = 0; i < 5; i++) await signIn('wrong-password').expect(401);
      await signIn(JANE_PASSWORD).expect(429);

      let res = await recovery('', { Email: ' JANE@example.com ' }).expect(200);
      expect(res.body).toStrictEqual({ Message: SENT, ErrorList: [''] });
      // Sent right after the response, not before it.
      expect(queuedEmailRepository.emails).toHaveLength(0);
      expect(backgroundWork.names).toEqual(['Sending a private email']);
      await backgroundWork.runAll();

      expect(emailSender.sent).toHaveLength(1);
      expect(emailSender.sent[0]).toMatchObject({
        to: 'jane@example.com',
        toName: 'Jane Doe',
        subject: 'Reset your Rs Stationers password',
      });
      const token = linkToken();
      expect(emailSender.sent[0].text).toContain(
        `Reset password: https://rsstationers.test/passwordrecovery/confirm?token=${token}`,
      );
      // The outbox records it was sent, without the link; the customer
      // record keeps only the token's hash.
      expect(queuedEmailRepository.emails).toStrictEqual([
        expect.objectContaining({
          template: 'Customer.PasswordRecovery',
          to: 'jane@example.com',
          toName: 'Jane Doe',
          subject: 'Reset your Rs Stationers password',
          customerId: 1,
          orderId: null,
          redacted: true,
          sentTries: 1,
          sentAt: expect.any(Date) as unknown,
        }),
      ]);
      expect(JSON.stringify(queuedEmailRepository.emails)).not.toContain(token);
      expect(customerRepository.recoveryOf(1).tokenHash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );

      res = await recovery('/check', { Token: token }).expect(200);
      expect(res.body).toStrictEqual({
        Data: { Email: 'jane@example.com' },
        Message: '',
        ErrorList: [''],
      });

      res = await recovery('/confirm', {
        Token: token,
        NewPassword: NEW_PASSWORD,
        ConfirmNewPassword: 'something-else',
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.ConfirmNewPassword must match Data.NewPassword',
      ]);
      await recovery('/confirm', {
        Token: token,
        NewPassword: '123',
        ConfirmNewPassword: '123',
      }).expect(400);

      res = await recovery('/confirm', {
        Token: token,
        NewPassword: NEW_PASSWORD,
        ConfirmNewPassword: NEW_PASSWORD,
      }).expect(200);
      expect(res.body).toStrictEqual({
        Message: 'Your password has been changed',
        ErrorList: [''],
      });

      res = await getInfo(otherDevice).expect(401);
      expectAppError(res.body, 'Invalid or expired token');
      // The lockout is lifted, and only the new password works.
      await signIn(JANE_PASSWORD).expect(401);
      await signIn(NEW_PASSWORD).expect(200);

      // The link works once.
      for (const [path, data] of [
        ['/check', { Token: token }],
        [
          '/confirm',
          {
            Token: token,
            NewPassword: 'another-one',
            ConfirmNewPassword: 'another-one',
          },
        ],
      ] as const) {
        res = await recovery(path, data).expect(400);
        expectAppError(res.body, INVALID_LINK, [
          'Data.Token is wrong, used or expired; ask for a new link',
        ]);
      }
    });

    it('answers the same for an unknown email, and sends an account one email in 2 minutes', async () => {
      await registerCustomer();

      let res = await recovery('', { Email: 'nobody@example.com' }).expect(200);
      expect(res.body).toStrictEqual({ Message: SENT, ErrorList: [''] });
      expect(backgroundWork.names).toEqual([]);

      await recovery('', { Email: 'jane@example.com' }).expect(200);
      res = await recovery('', { Email: 'jane@example.com' }).expect(200);
      expect(res.body).toStrictEqual({ Message: SENT, ErrorList: [''] });
      await backgroundWork.runAll();
      expect(queuedEmailRepository.emails).toHaveLength(1);
      expect(emailSender.sent).toHaveLength(1);

      res = await recovery('', { Email: 'not an email' }).expect(400);
      expect(res.body).toMatchObject({
        Data: null,
        Message: 'Validation failed',
      });
      await recovery('/check', { Token: 'not-a-token' }).expect(400);

      // 5 requests in 15 minutes per IP address.
      await recovery('', { Email: 'nobody@example.com' }).expect(200);
      res = await recovery('', { Email: 'nobody@example.com' }).expect(429);
      expectAppError(res.body, 'Too many requests; try again later');
    });

    it('keeps only a redacted record, which an admin sees but cannot send again', async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      const adminEmails = (method: 'get' | 'post', path: string) =>
        request(http)
          [method](`/api/v1/admin/emails${path}`)
          .set('deviceId', DEVICE_ID)
          .set('Token', token);

      // The SMTP server refuses it.
      emailSender.failNext = 1;
      await recovery('', { Email: 'jane@example.com' }).expect(200);
      await backgroundWork.runAll();
      expect(emailSender.sent).toHaveLength(0);

      // The job never tries it again: there is no body to send.
      let res = await request(http)
        .get('/api/v1/internal/jobs/send-emails')
        .set('Authorization', 'Bearer e2e-cron-secret-of-32-characters')
        .expect(200);
      expect(res.body).toMatchObject({ data: { sent: 0, failed: 0 } });

      res = await adminEmails('get', '?status=Failed').expect(200);
      expect(res.body).toMatchObject({
        data: {
          totalCount: 1,
          items: [
            {
              queuedEmailId: 1,
              template: 'Customer.PasswordRecovery',
              status: 'Failed',
              sentTries: 1,
              redacted: true,
              lastError: 'connect ECONNREFUSED 127.0.0.1:587',
            },
          ],
        },
      });
      res = await adminEmails('get', '/1').expect(200);
      expect(res.body).toMatchObject({
        data: {
          redacted: true,
          text: expect.stringContaining('Not stored') as unknown,
        },
      });
      expect(JSON.stringify(res.body)).not.toContain('token=');

      res = await adminEmails('post', '/1/requeue').expect(409);
      expect(res.body).toMatchObject({
        success: false,
        message: 'This email cannot be sent again',
      });
      expect(queuedEmailRepository.emails).toHaveLength(1);
    });

    it('drops a pending link when the email changes', async () => {
      const token = await registerCustomer();
      await recovery('', { Email: 'jane@example.com' }).expect(200);
      await backgroundWork.runAll();
      const link = linkToken();

      await request(http)
        .post('/api/v1/customer/info')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send({
          Data: {
            ...janeInfo,
            Email: 'jane.doe@example.com',
            Password: JANE_PASSWORD,
          },
        })
        .expect(200);

      const res = await recovery('/check', { Token: link }).expect(400);
      expectAppError(res.body, INVALID_LINK, [
        'Data.Token is wrong, used or expired; ask for a new link',
      ]);
    });
  });

  const getProduct = (productId: number | string, token?: string) => {
    const req = request(http)
      .get(`/api/v1/product/${productId}`)
      .set('deviceId', DEVICE_ID);
    return token ? req.set('Token', token) : req;
  };
  const changeAttributes = (productId: number, data: object) =>
    request(http)
      .post(`/api/v1/product/${productId}/attributechange`)
      .set('deviceId', DEVICE_ID)
      .send({ Data: data });
  const addToCart = (
    data: object,
    { deviceId = DEVICE_ID, token }: { deviceId?: string; token?: string } = {},
  ) => {
    const req = request(http)
      .post('/api/v1/shoppingcart/items')
      .set('deviceId', deviceId);
    return (token ? req.set('Token', token) : req).send({ Data: data });
  };
  const sizeAndColor = (size: number, color: number) => [
    { AttributeId: 1, ValueIds: [size] },
    { AttributeId: 2, ValueIds: [color] },
  ];

  describe('GET /api/v1/product/:productId', () => {
    it('serves guests the product page in the mobile app envelope', async () => {
      const res = await getProduct(1001).expect(200);

      const body = res.body as Record<string, unknown>;
      expect(Object.keys(body)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(body).toMatchObject({
        Message: '',
        ErrorList: [''],
        Data: {
          Id: 1001,
          Name: 'Classic Canvas Sneaker',
          SeName: 'classic-canvas-sneaker',
          ShareUrl: 'https://rsstationers.test/classic-canvas-sneaker',
          Sku: 'SNK-11-23',
          Price: 1450,
          OldPrice: 1800,
          Discount: 19,
          DiscountValue: 350,
          InStock: true,
          IsFreeShipping: true,
          DeliveryDate: '2-3 days',
          ReturnPolicy: '7-day easy return',
          Manufacturers: [{ Id: 5, Name: 'Bata' }],
          ProductTags: [
            { Name: 'casual', SeName: 'casual' },
            { Name: 'Back to School', SeName: 'back-to-school' },
          ],
          IsInWishlist: false,
          ShoppingCartEnabled: true,
          TotalShoppingCartProducts: 0,
        },
      });
    });

    it('also serves signed-in customers', async () => {
      await getProduct(1001, await registerCustomer()).expect(200);
    });

    it('rejects a valid Token whose account does not exist', async () => {
      const res = await getProduct(1001, signToken(424242)).expect(401);
      expectAppError(res.body, 'Invalid or expired token');
    });

    it('returns 404 in the mobile envelope for an unknown or hidden product', async () => {
      productRepository.reset();
      const res = await getProduct(999).expect(404);
      expectAppError(res.body, 'Product not found', [
        'There is no product with id 999',
      ]);
    });

    it.each(['abc', '0', '-1', '1.5', '99999999999'])(
      'returns 400 for the id %j',
      async (productId) => {
        const res = await getProduct(productId).expect(400);
        expectAppError(res.body, 'Validation failed', [
          'productId must be a whole number from 1 to 2147483647',
        ]);
      },
    );

    it('returns 400 without a deviceId header and 401 for an invalid Token', async () => {
      const missing = await request(http)
        .get('/api/v1/product/1001')
        .expect(400);
      expectAppError(missing.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);

      const invalid = await getProduct(1001, 'not-a-jwt').expect(401);
      expectAppError(invalid.body, 'Invalid or expired token');
    });
  });

  describe('POST /api/v1/product/:productId/attributechange', () => {
    it('returns the price, stock and picture for the selection', async () => {
      const res = await changeAttributes(1001, {
        Attributes: sizeAndColor(13, 21),
      }).expect(200);

      expect(res.body).toMatchObject({
        Message: '',
        ErrorList: [''],
        Data: {
          ProductId: 1001,
          Sku: 'SNK-13-21',
          Price: 1550,
          FormattedPrice: 'tk 1,550.00',
          OldPrice: 1900,
          Discount: 18,
          StockQuantity: 8,
          StockAvailability: '8 in stock',
          DefaultPictureModel: { Id: 2 },
          IsSelectionComplete: true,
          MissingAttributeIds: [],
        },
      });
    });

    it('accepts a partial selection', async () => {
      const res = await changeAttributes(1001, {
        Attributes: [{ AttributeId: 1, ValueIds: [13] }],
      }).expect(200);

      expect(res.body).toMatchObject({
        Data: {
          IsSelectionComplete: false,
          MissingAttributeIds: [2],
          StockAvailability: 'Choose all required options',
        },
      });
    });

    it('rejects attributes or values the product does not have', async () => {
      const res = await changeAttributes(1001, {
        Attributes: [{ AttributeId: 9, ValueIds: [1] }],
      }).expect(400);

      expectAppError(res.body, 'Invalid product attributes', [
        'Attribute 9 does not belong to this product',
      ]);
    });

    it('rejects a body that fails validation', async () => {
      const res = await changeAttributes(1001, {
        Attributes: [{ AttributeId: 0, ValueIds: ['a'] }],
        Extra: true,
      }).expect(400);

      const body = res.body as { Message: string; ErrorList: string[] };
      expect(body.Message).toBe('Validation failed');
      expect(body.ErrorList).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/Extra should not exist/),
          expect.stringMatching(/AttributeId must not be less than 1/),
          expect.stringMatching(/ValueIds must be an integer number/),
        ]),
      );
    });
  });

  describe('POST /api/v1/shoppingcart/items', () => {
    it('adds to the guest cart of the device and raises the quantity on a repeat', async () => {
      const first = await addToCart({
        ProductId: 1001,
        Quantity: 2,
        Attributes: sizeAndColor(11, 21),
      }).expect(200);

      expect(first.body).toStrictEqual({
        Data: { ProductId: 1001, Quantity: 2, TotalShoppingCartProducts: 2 },
        Message: 'The product has been added to your shopping cart',
        ErrorList: [''],
      });

      const second = await addToCart({
        ProductId: 1001,
        Quantity: 1,
        Attributes: sizeAndColor(11, 21),
      }).expect(200);
      expect(second.body).toMatchObject({
        Data: { Quantity: 3, TotalShoppingCartProducts: 3 },
      });
    });

    it('keeps carts apart per device and per customer, and shows the count on the product page', async () => {
      const item = {
        ProductId: 1002,
        Quantity: 2,
        Attributes: [{ AttributeId: 1, ValueIds: [12] }],
      };
      const token = await registerCustomer();

      await addToCart(item).expect(200);
      await addToCart({ ...item, Quantity: 3 }, { token }).expect(200);
      const otherDevice = await addToCart(item, {
        deviceId: 'other-device',
      }).expect(200);
      expect(otherDevice.body).toMatchObject({
        Data: { TotalShoppingCartProducts: 2 },
      });

      const guestPage = await getProduct(1001).expect(200);
      expect(guestPage.body).toMatchObject({
        Data: { TotalShoppingCartProducts: 2 },
      });
      const customerPage = await getProduct(1001, token).expect(200);
      expect(customerPage.body).toMatchObject({
        Data: { TotalShoppingCartProducts: 3 },
      });
    });

    it('explains why a product cannot be added', async () => {
      const incomplete = await addToCart({
        ProductId: 1001,
        Quantity: 1,
        Attributes: [{ AttributeId: 1, ValueIds: [11] }],
      }).expect(400);
      expectAppError(
        incomplete.body,
        'The product could not be added to the cart',
        ['Please select Color'],
      );

      const tooMany = await addToCart({
        ProductId: 1001,
        Quantity: 6,
        Attributes: sizeAndColor(11, 21),
      }).expect(400);
      expectAppError(
        tooMany.body,
        'The product could not be added to the cart',
        ['Only 5 left in stock'],
      );
    });

    it('returns 404 for an unknown product', async () => {
      const res = await addToCart({
        ProductId: 999,
        Quantity: 1,
        Attributes: null,
      }).expect(404);
      expectAppError(res.body, 'Product not found', [
        'There is no product with id 999',
      ]);
    });

    it('validates the body', async () => {
      const res = await addToCart({
        ProductId: 1001,
        Quantity: 0,
        Attributes: null,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.Quantity must not be less than 1',
      ]);
    });

    it("rejects a valid Token whose account does not exist, so it cannot reach another customer's cart", async () => {
      const res = await addToCart(
        { ProductId: 1001, Quantity: 1, Attributes: sizeAndColor(11, 21) },
        { token: signToken(424242) },
      ).expect(401);
      expectAppError(res.body, 'Invalid or expired token');
    });

    it('returns 400 without a deviceId header', async () => {
      const res = await request(http)
        .post('/api/v1/shoppingcart/items')
        .send({ Data: { ProductId: 1001, Quantity: 1, Attributes: null } })
        .expect(400);
      expectAppError(res.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);
    });
  });

  describe('/api/v1/shoppingcart', () => {
    type CartBody = {
      Data: {
        Items: { Id: string; Quantity: number; ProductId: number }[];
        SubTotal: number;
      };
    };
    const cartRequest = (
      method: 'get' | 'put' | 'delete',
      path: string,
      {
        deviceId = DEVICE_ID,
        token,
      }: { deviceId?: string; token?: string } = {},
    ) => {
      const req = request(http)
        [method](`/api/v1/shoppingcart${path}`)
        .set('deviceId', deviceId);
      return token ? req.set('Token', token) : req;
    };
    const getCart = (options?: { deviceId?: string; token?: string }) =>
      cartRequest('get', '', options);
    const updateItem = (
      itemId: string,
      quantity: number,
      options?: { deviceId?: string; token?: string },
    ) =>
      cartRequest('put', `/items/${itemId}`, options).send({
        Data: { Quantity: quantity },
      });
    const removeItem = (
      itemId: string,
      options?: { deviceId?: string; token?: string },
    ) => cartRequest('delete', `/items/${itemId}`, options);
    /** Registers a second customer from another device. */
    const otherCustomerToken = async () => {
      const res = await request(http)
        .post('/api/v1/customer/register')
        .set('deviceId', 'sams-device')
        .send({
          Data: {
            ...janeInfo,
            Email: 'sam@example.com',
            Phone: '+8801800000000',
            Password: JANE_PASSWORD,
          },
        })
        .expect(200);
      return (res.body as { Data: { Token: string } }).Data.Token;
    };
    /** The ids of the lines in the cart, oldest first. */
    const lineIds = async (options?: { deviceId?: string; token?: string }) => {
      const res = await getCart(options).expect(200);
      return (res.body as CartBody).Data.Items.map((item) => item.Id);
    };
    const mediumRed = {
      ProductId: 1001,
      Quantity: 2,
      Attributes: sizeAndColor(11, 21),
    };
    const notebooks = {
      ProductId: 1002,
      Quantity: 3,
      Attributes: [{ AttributeId: 1, ValueIds: [12] }],
    };
    const emptyCart = {
      Items: [],
      SubTotal: 0,
      FormattedSubTotal: 'tk 0.00',
      SubTotalDiscount: 0,
      FormattedSubTotalDiscount: null,
      AppliedCoupons: [],
      TotalShoppingCartProducts: 0,
      Warnings: [],
      IsCheckoutAllowed: false,
    };

    it('returns the empty cart of a new device', async () => {
      const res = await getCart().expect(200);
      expect(res.body).toStrictEqual({
        Data: emptyCart,
        Message: '',
        ErrorList: [''],
      });
    });

    it("prices every line at today's prices", async () => {
      await addToCart(mediumRed).expect(200);
      await addToCart(notebooks).expect(200);

      const res = await getCart().expect(200);
      expect(res.body).toStrictEqual({
        Data: {
          Items: [
            {
              Id: expect.stringMatching(/^[0-9a-f]{24}$/) as unknown,
              ProductId: 1001,
              ProductName: 'Classic Canvas Sneaker',
              ProductSeName: 'classic-canvas-sneaker',
              Sku: 'SNK-11-21',
              Picture: {
                Id: 2,
                ImageUrl: 'https://cdn.test/red.jpg',
                ThumbImageUrl: 'https://cdn.test/red.jpg',
                FullSizeImageUrl: 'https://cdn.test/red-full.jpg',
                Title: 'red',
                AlternateText: null,
              },
              AttributeInfo: 'Size: M; Color: Red',
              Attributes: sizeAndColor(11, 21),
              UnitPrice: 1450,
              FormattedUnitPrice: 'tk 1,450.00',
              SubTotal: 2900,
              FormattedSubTotal: 'tk 2,900.00',
              Discount: 0,
              FormattedDiscount: null,
              Quantity: 2,
              OrderMinimumQuantity: 1,
              OrderMaximumQuantity: 10,
              Warnings: [],
            },
            {
              Id: expect.stringMatching(/^[0-9a-f]{24}$/) as unknown,
              ProductId: 1002,
              ProductName: 'A5 Spiral Notebook',
              ProductSeName: 'a5-spiral-notebook',
              Sku: 'NB-A5',
              Picture: null,
              AttributeInfo: 'Pages: 200 pages',
              Attributes: [{ AttributeId: 1, ValueIds: [12] }],
              UnitPrice: 160,
              FormattedUnitPrice: 'tk 160.00',
              SubTotal: 480,
              FormattedSubTotal: 'tk 480.00',
              Discount: 0,
              FormattedDiscount: null,
              Quantity: 3,
              OrderMinimumQuantity: 2,
              OrderMaximumQuantity: 100,
              Warnings: [],
            },
          ],
          SubTotal: 3380,
          FormattedSubTotal: 'tk 3,380.00',
          SubTotalDiscount: 0,
          FormattedSubTotalDiscount: null,
          AppliedCoupons: [],
          TotalShoppingCartProducts: 5,
          Warnings: [],
          IsCheckoutAllowed: true,
        },
        Message: '',
        ErrorList: [''],
      });
    });

    it('keeps lines that can no longer be bought, with warnings that block checkout', async () => {
      await addToCart(mediumRed).expect(200);
      await addToCart(notebooks).expect(200);
      productRepository.update(1001, { published: false });
      productRepository.update(1002, { price: 100 });

      const res = await getCart().expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Items: [
            {
              ProductId: 1001,
              ProductName: null,
              UnitPrice: null,
              SubTotal: null,
              Warnings: ['This product is no longer available'],
            },
            // Today's price: 100 + 40 for 200 pages.
            { ProductId: 1002, UnitPrice: 140, SubTotal: 420, Warnings: [] },
          ],
          SubTotal: 420,
          TotalShoppingCartProducts: 5,
          Warnings: [],
          IsCheckoutAllowed: false,
        },
      });
    });

    it("warns about a subtotal below the store's minimum order", async () => {
      await settingsRepository.saveSettings({
        ...DEFAULT_STORE_SETTINGS,
        orderMinimumSubtotal: 5000,
      });
      await addToCart(notebooks).expect(200);

      const res = await getCart().expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Warnings: ['Minimum order sub-total amount is tk 5,000.00'],
          IsCheckoutAllowed: false,
        },
      });
    });

    it('changes the quantity of a line and returns the cart', async () => {
      await addToCart(mediumRed).expect(200);
      const [itemId] = await lineIds();

      const res = await updateItem(itemId, 4).expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Items: [{ Id: itemId, Quantity: 4, SubTotal: 5800 }],
          SubTotal: 5800,
          TotalShoppingCartProducts: 4,
        },
        Message: 'The shopping cart has been updated',
        ErrorList: [''],
      });
    });

    it('refuses a quantity the line cannot be bought in', async () => {
      await addToCart(mediumRed).expect(200);
      const [itemId] = await lineIds();

      const tooMany = await updateItem(itemId, 6).expect(400);
      expectAppError(tooMany.body, 'The cart item could not be updated', [
        'Only 5 left in stock',
      ]);
      const none = await updateItem(itemId, 0).expect(400);
      expectAppError(none.body, 'Validation failed', [
        'Data.Quantity must not be less than 1',
      ]);

      const res = await getCart().expect(200);
      expect(res.body).toMatchObject({ Data: { Items: [{ Quantity: 2 }] } });
    });

    it('counts every line of a product against its stock and its maximum', async () => {
      // Plain and gift-wrapped medium red take from the same 5.
      const giftWrapped = {
        ...mediumRed,
        Quantity: 3,
        Attributes: [
          ...sizeAndColor(11, 21),
          { AttributeId: 3, ValueIds: [31] },
        ],
      };
      await addToCart(mediumRed).expect(200);
      await addToCart(giftWrapped).expect(200);
      let res = await addToCart({ ...giftWrapped, Quantity: 1 }).expect(400);
      expectAppError(res.body, 'The product could not be added to the cart', [
        'Only 5 left in stock (5 already in your cart)',
      ]);
      const [plainId] = await lineIds();
      res = await updateItem(plainId, 3).expect(400);
      expectAppError(res.body, 'The cart item could not be updated', [
        'Only 5 left in stock (3 more in your cart with other options)',
      ]);
      // Other sizes have stock of their own but count towards the 10.
      res = await addToCart({
        ...mediumRed,
        Quantity: 6,
        Attributes: sizeAndColor(13, 21),
      }).expect(400);
      expectAppError(res.body, 'The product could not be added to the cart', [
        'You can buy at most 10 of this product (5 already in your cart)',
      ]);

      // Stock sold since: both lines say so, and checkout waits.
      await productRepository.setStock(1001, '1:11|2:21', 4);
      res = await getCart().expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Items: [
            {
              Quantity: 2,
              Warnings: [
                'Only 4 left in stock (3 more in your cart with other options)',
              ],
            },
            {
              Quantity: 3,
              Warnings: [
                'Only 4 left in stock (2 more in your cart with other options)',
              ],
            },
          ],
          IsCheckoutAllowed: false,
        },
      });
    });

    it('removes one line, then empties the cart', async () => {
      await addToCart(mediumRed).expect(200);
      await addToCart(notebooks).expect(200);
      const [sneakers, books] = await lineIds();

      // Ids are not case-sensitive.
      const removed = await removeItem(sneakers.toUpperCase()).expect(200);
      expect(removed.body).toMatchObject({
        Data: { Items: [{ Id: books }], TotalShoppingCartProducts: 3 },
        Message: 'The product has been removed from your shopping cart',
      });

      const cleared = await cartRequest('delete', '').expect(200);
      expect(cleared.body).toStrictEqual({
        Data: emptyCart,
        Message: 'Your shopping cart is empty',
        ErrorList: [''],
      });
      // Emptying an empty cart is not an error.
      await cartRequest('delete', '').expect(200);
    });

    it("cannot reach a line in another device's or customer's cart", async () => {
      const token = await registerCustomer();
      await addToCart(mediumRed, { token }).expect(200);
      await addToCart(notebooks, { deviceId: 'other-device' }).expect(200);
      const [itemId] = await lineIds({ token });
      const notFound = (res: { body: unknown }) =>
        expectAppError(res.body, 'Cart item not found', [
          `There is no item ${itemId} in your cart`,
        ]);

      // The customer's device without the Token is a guest cart.
      notFound(await updateItem(itemId, 3).expect(404));
      notFound(
        await removeItem(itemId, { deviceId: 'other-device' }).expect(404),
      );
      notFound(
        await updateItem(itemId, 3, {
          token: await otherCustomerToken(),
        }).expect(404),
      );
      const res = await getCart({ token }).expect(200);
      expect(res.body).toMatchObject({
        Data: { Items: [{ Id: itemId, Quantity: 2 }] },
      });
    });

    it('rejects a malformed line id', async () => {
      const res = await removeItem('not-an-id').expect(400);
      expectAppError(res.body, 'Validation failed', [
        'itemId must be 24 hexadecimal characters',
      ]);
    });

    it("moves the device's guest cart into the account on register", async () => {
      await addToCart(mediumRed).expect(200);
      await addToCart(notebooks).expect(200);

      const token = await registerCustomer();

      const customerCart = await getCart({ token }).expect(200);
      expect(customerCart.body).toMatchObject({
        Data: {
          Items: [
            { ProductId: 1001, Quantity: 2 },
            { ProductId: 1002, Quantity: 3 },
          ],
          TotalShoppingCartProducts: 5,
        },
      });
      await expect(lineIds()).resolves.toEqual([]);
    });

    it("adds the device's guest cart to the customer's on login", async () => {
      const token = await registerCustomer();
      await addToCart(notebooks, { token }).expect(200);
      await addToCart({ ...notebooks, Quantity: 2 }).expect(200);
      await addToCart({ ...mediumRed, Quantity: 1 }).expect(200);

      await request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send({
          Data: {
            Phone: null,
            Otp: null,
            ChoosenEmail: null,
            Email: 'jane@example.com',
            PhoneEnabled: false,
            Password: JANE_PASSWORD,
            RememberMe: false,
          },
        })
        .expect(200);

      const res = await getCart({ token }).expect(200);
      expect(res.body).toMatchObject({
        Data: {
          // The same notebooks add up into one line.
          Items: [
            { ProductId: 1002, Quantity: 5 },
            { ProductId: 1001, Quantity: 1 },
          ],
          TotalShoppingCartProducts: 6,
        },
      });
      await expect(lineIds()).resolves.toEqual([]);
    });

    it('returns 400 without a deviceId header', async () => {
      const res = await request(http).get('/api/v1/shoppingcart').expect(400);
      expectAppError(res.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);
    });
  });

  describe('GET /api/v1/shoppingcart/estimateshipping', () => {
    const notebooks = {
      ProductId: 1002,
      Quantity: 3,
      Attributes: [{ AttributeId: 1, ValueIds: [12] }],
    };
    const estimate = (query: string, token?: string) => {
      const req = request(http)
        .get(`/api/v1/shoppingcart/estimateshipping${query}`)
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    const option = (
      ShippingMethodId: number,
      Rate: number,
      FormattedRate = `tk ${Rate.toFixed(2)}`,
    ) => ({
      ShippingMethodId,
      Name: ShippingMethodId === 1 ? 'Standard delivery' : 'Express delivery',
      Description: ShippingMethodId === 1 ? '2 to 4 days' : null,
      Rate,
      FormattedRate,
    });
    const estimateBody = (Data: object) => ({
      Data: {
        ShippingOptions: [],
        IsFreeShipping: false,
        AmountToFreeShipping: null,
        FormattedAmountToFreeShipping: null,
        Warnings: [],
        ...Data,
      },
      Message: '',
      ErrorList: [''],
    });
    const subTotal = async () =>
      (
        (
          await request(http)
            .get('/api/v1/shoppingcart')
            .set('deviceId', DEVICE_ID)
            .expect(200)
        ).body as { Data: { SubTotal: number } }
      ).Data.SubTotal;

    /**
     * Standard delivers everywhere (120), cheaper in Dhaka (60); Express only
     * to Mirpur (150); Parcel is inactive.
     */
    const seedShipping = async () => {
      const standard = await shippingMethodRepository.create({
        name: 'Standard delivery',
        description: '2 to 4 days',
        displayOrder: 0,
        active: true,
      });
      const express = await shippingMethodRepository.create({
        name: 'Express delivery',
        description: null,
        displayOrder: 1,
        active: true,
      });
      const parcel = await shippingMethodRepository.create({
        name: 'Parcel',
        description: null,
        displayOrder: -1,
        active: false,
      });
      for (const [method, districtId, cityId, rate] of [
        [standard, null, null, 120],
        [standard, 14, null, 60],
        [express, 14, 6, 150],
        [parcel, null, null, 10],
      ] as const) {
        await shippingRateRepository.create({
          shippingMethodId: method.shippingMethodId,
          districtId,
          cityId,
          rate,
        });
      }
    };

    it('lists each active method that delivers to the place, at its most specific rate', async () => {
      await seedShipping();
      await addToCart(notebooks).expect(200);

      let res = await estimate('?DistrictId=14&AreaId=6').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({ ShippingOptions: [option(1, 60), option(2, 150)] }),
      );

      res = await estimate('?DistrictId=14&AreaId=4').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({ ShippingOptions: [option(1, 60)] }),
      );

      // Chattogram has no cities, and only the default rate.
      res = await estimate('?DistrictId=10').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({ ShippingOptions: [option(1, 120)] }),
      );
    });

    it("ships free from the store's free-shipping amount on, and says what is missing", async () => {
      await seedShipping();
      await addToCart(notebooks).expect(200);
      const amount = (await subTotal()) + 100;
      await settingsRepository.saveSettings({
        ...DEFAULT_STORE_SETTINGS,
        freeShippingOverAmount: amount,
      });

      let res = await estimate('?DistrictId=10').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({
          ShippingOptions: [option(1, 120)],
          AmountToFreeShipping: 100,
          FormattedAmountToFreeShipping: 'tk 100.00',
        }),
      );

      await addToCart({ ...notebooks, Quantity: 10 }).expect(200);
      res = await estimate('?DistrictId=14&AreaId=6').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({
          ShippingOptions: [option(1, 0), option(2, 0)],
          IsFreeShipping: true,
        }),
      );
    });

    it('ships free when every product does', async () => {
      await seedShipping();
      // The sneaker ships free.
      await addToCart({
        ProductId: 1001,
        Quantity: 1,
        Attributes: sizeAndColor(11, 21),
      }).expect(200);

      const res = await estimate('?DistrictId=10').expect(200);
      expect(res.body).toMatchObject({
        Data: { ShippingOptions: [option(1, 0)], IsFreeShipping: true },
      });
    });

    it("estimates the signed-in customer's cart", async () => {
      await seedShipping();
      const token = await registerCustomer();
      await addToCart(notebooks, { token }).expect(200);

      const res = await estimate('?DistrictId=10', token).expect(200);
      expect(res.body).toMatchObject({
        Data: { ShippingOptions: [option(1, 120)] },
      });
    });

    it('says why there are no options: an empty cart, or no method delivers there', async () => {
      let res = await estimate('?DistrictId=10').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({ Warnings: ['Your shopping cart is empty'] }),
      );

      await addToCart(notebooks).expect(200);
      res = await estimate('?DistrictId=10').expect(200);
      expect(res.body).toStrictEqual(
        estimateBody({
          Warnings: ['No shipping method delivers to this place'],
        }),
      );
    });

    it('rejects a place customers cannot choose', async () => {
      for (const [query, error] of [
        ['?DistrictId=99', 'DistrictId must be a published district'],
        ['?DistrictId=14', 'AreaId is required'],
        [
          '?DistrictId=14&AreaId=11',
          'AreaId must be a published area of the district',
        ],
      ] as const) {
        const res = await estimate(query).expect(400);
        expectAppError(res.body, 'Validation failed', [error]);
      }

      const res = await estimate('?AreaId=abc').expect(400);
      expect((res.body as { ErrorList: string[] }).ErrorList).toEqual(
        expect.arrayContaining([
          'DistrictId must be an integer number',
          'AreaId must be an integer number',
        ]),
      );
    });
  });

  describe('/api/v1/wishlist', () => {
    type Options = { deviceId?: string; token?: string };
    type WishlistBody = {
      Data: {
        Items: {
          Id: string;
          ProductId: number;
          Quantity: number;
          InStock: boolean;
          Warnings: string[];
        }[];
        TotalWishlistProducts: number;
        TotalShoppingCartProducts: number;
      };
      Message: string;
    };
    const wishlistRequest = (
      method: 'get' | 'post' | 'delete',
      path: string,
      { deviceId = DEVICE_ID, token }: Options = {},
    ) => {
      const req = request(http)
        [method](`/api/v1/wishlist${path}`)
        .set('deviceId', deviceId);
      return token ? req.set('Token', token) : req;
    };
    const getWishlist = (options?: Options) =>
      wishlistRequest('get', '', options);
    const addToWishlist = (data: object, options?: Options) =>
      wishlistRequest('post', '/items', options).send({ Data: data });
    const removeFromWishlist = (itemId: string, options?: Options) =>
      wishlistRequest('delete', `/items/${itemId}`, options);
    const moveToCart = (itemId: string, options?: Options) =>
      wishlistRequest('post', `/items/${itemId}/movetocart`, options);
    const getCart = (options: Options = {}) => {
      const req = request(http)
        .get('/api/v1/shoppingcart')
        .set('deviceId', options.deviceId ?? DEVICE_ID);
      return options.token ? req.set('Token', options.token) : req;
    };
    const items = async (options?: Options) =>
      ((await getWishlist(options).expect(200)).body as WishlistBody).Data
        .Items;

    /** Sneaker XL green: sold, but out of stock. */
    const xlGreen = {
      ProductId: 1001,
      Quantity: 1,
      Attributes: sizeAndColor(13, 22),
    };
    const mediumRed = {
      ProductId: 1001,
      Quantity: 2,
      Attributes: sizeAndColor(11, 21),
    };
    const notebooks = {
      ProductId: 1002,
      Quantity: 3,
      Attributes: [{ AttributeId: 1, ValueIds: [12] }],
    };

    it('keeps a product that is out of stock, raising the quantity on a repeat', async () => {
      const first = await addToWishlist(xlGreen).expect(200);
      expect(first.body).toStrictEqual({
        Data: { ProductId: 1001, Quantity: 1, TotalWishlistProducts: 1 },
        Message: 'The product has been added to your wishlist',
        ErrorList: [''],
      });

      const again = await addToWishlist(xlGreen).expect(200);
      expect(again.body).toMatchObject({
        Data: { Quantity: 2, TotalWishlistProducts: 2 },
      });
    });

    it("GET lists the lines at today's prices, with their stock", async () => {
      await addToWishlist(xlGreen).expect(200);
      await addToCart({ ...notebooks, Quantity: 2 }).expect(200);

      const res = await getWishlist().expect(200);
      const body = res.body as WishlistBody;
      expect(body).toMatchObject({
        Data: {
          Items: [
            {
              ProductId: 1001,
              ProductName: 'Classic Canvas Sneaker',
              ProductSeName: 'classic-canvas-sneaker',
              Sku: 'SNK-13-22',
              Picture: { Id: 3 },
              AttributeInfo: 'Size: XL; Color: Green',
              Attributes: [
                { AttributeId: 1, ValueIds: [13] },
                { AttributeId: 2, ValueIds: [22] },
              ],
              UnitPrice: 1550,
              FormattedUnitPrice: 'tk 1,550.00',
              SubTotal: 1550,
              FormattedSubTotal: 'tk 1,550.00',
              Quantity: 1,
              OrderMinimumQuantity: 1,
              OrderMaximumQuantity: 10,
              Warnings: [],
              InStock: false,
            },
          ],
          TotalWishlistProducts: 1,
          TotalShoppingCartProducts: 2,
        },
        Message: '',
        ErrorList: [''],
      });
      expect(body.Data.Items[0].Id).toMatch(/^[0-9a-f]{24}$/);
    });

    it('keeps the wishlist apart from the cart, even for the same product and values', async () => {
      await addToCart(mediumRed).expect(200);
      await addToWishlist({ ...mediumRed, Quantity: 1 }).expect(200);

      await expect(items()).resolves.toMatchObject([
        { ProductId: 1001, Quantity: 1, InStock: true },
      ]);
      const cart = await getCart().expect(200);
      expect(cart.body).toMatchObject({
        Data: { Items: [{ ProductId: 1001, Quantity: 2 }] },
      });
      await expect(items({ deviceId: 'another-device' })).resolves.toEqual([]);
    });

    it('refuses an incomplete selection, a quantity outside the limits and an unknown product', async () => {
      const incomplete = await addToWishlist({
        ProductId: 1001,
        Quantity: 1,
        Attributes: [],
      }).expect(400);
      expectAppError(
        incomplete.body,
        'The product could not be added to the wishlist',
        ['Please select Size', 'Please select Color'],
      );

      const tooFew = await addToWishlist({ ...notebooks, Quantity: 1 }).expect(
        400,
      );
      expectAppError(
        tooFew.body,
        'The product could not be added to the wishlist',
        ['The minimum quantity for this product is 2'],
      );

      const unknown = await addToWishlist({
        ...notebooks,
        ProductId: 999,
      }).expect(404);
      expectAppError(unknown.body, 'Product not found', [
        'There is no product with id 999',
      ]);
      await addToWishlist({ ...notebooks, Quantity: 0 }).expect(400);
      await expect(items()).resolves.toEqual([]);
    });

    it('shows on the product page whether the wishlist has the product', async () => {
      const isInWishlist = async (productId: number, token?: string) =>
        (
          (await getProduct(productId, token).expect(200)).body as {
            Data: { IsInWishlist: boolean };
          }
        ).Data.IsInWishlist;

      await expect(isInWishlist(1001)).resolves.toBe(false);
      await addToWishlist(xlGreen).expect(200);
      await expect(isInWishlist(1001)).resolves.toBe(true);
      await expect(isInWishlist(1002)).resolves.toBe(false);

      // In the cart only is not in the wishlist.
      await addToCart(notebooks).expect(200);
      await expect(isInWishlist(1002)).resolves.toBe(false);
    });

    it('moves a line to the cart and out of the wishlist', async () => {
      await addToWishlist(notebooks).expect(200);
      await addToWishlist(xlGreen).expect(200);
      const [notebookLine] = await items();

      const res = await moveToCart(notebookLine.Id).expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Items: [{ ProductId: 1001 }],
          TotalWishlistProducts: 1,
          TotalShoppingCartProducts: 3,
        },
        Message: 'The product has been moved to your shopping cart',
        ErrorList: [''],
      });
      const cart = await getCart().expect(200);
      expect(cart.body).toMatchObject({
        Data: {
          Items: [
            {
              ProductId: 1002,
              Quantity: 3,
              Attributes: [{ AttributeId: 1, ValueIds: [12] }],
            },
          ],
        },
      });
      await moveToCart(notebookLine.Id).expect(404);
    });

    it('keeps a line the cart refuses, saying why', async () => {
      await addToWishlist(xlGreen).expect(200);
      const [line] = await items();

      const res = await moveToCart(line.Id).expect(400);
      expectAppError(res.body, 'The product could not be added to the cart', [
        'This product is out of stock',
      ]);
      await expect(items()).resolves.toMatchObject([{ Id: line.Id }]);

      productRepository.update(1001, { published: false });
      const gone = await moveToCart(line.Id).expect(400);
      expectAppError(gone.body, 'The product could not be added to the cart', [
        'This product is no longer available',
      ]);
    });

    it('keeps lines whose product is no longer sold, with a warning', async () => {
      await addToWishlist(notebooks).expect(200);
      productRepository.update(1002, { published: false });

      await expect(items()).resolves.toMatchObject([
        {
          ProductId: 1002,
          ProductName: null,
          UnitPrice: null,
          InStock: false,
          Warnings: ['This product is no longer available'],
        },
      ]);
    });

    it("removes a line, and 404s one that is not in the caller's wishlist", async () => {
      await addToWishlist(xlGreen).expect(200);
      const [line] = await items();

      await removeFromWishlist(line.Id, { deviceId: 'another-device' }).expect(
        404,
      );
      await moveToCart(line.Id, { deviceId: 'another-device' }).expect(404);

      const res = await removeFromWishlist(line.Id).expect(200);
      expect(res.body).toMatchObject({
        Data: { Items: [], TotalWishlistProducts: 0 },
        Message: 'The product has been removed from your wishlist',
      });

      const again = await removeFromWishlist(line.Id).expect(404);
      expectAppError(again.body, 'Wishlist item not found', [
        `There is no item ${line.Id} in your wishlist`,
      ]);
      const invalid = await removeFromWishlist('not-an-id').expect(400);
      expectAppError(invalid.body, 'Validation failed', [
        'itemId must be 24 hexadecimal characters',
      ]);
    });

    it("moves the device's guest wishlist into the account on register, and follows the account", async () => {
      await addToWishlist(xlGreen).expect(200);
      await addToCart(notebooks).expect(200);

      const token = await registerCustomer();

      await expect(items({ token })).resolves.toMatchObject([
        { ProductId: 1001, Quantity: 1 },
      ]);
      await expect(items()).resolves.toEqual([]);
      await expect(
        items({ token, deviceId: 'janes-tablet' }),
      ).resolves.toHaveLength(1);
      const cart = await getCart({ token }).expect(200);
      expect(cart.body).toMatchObject({
        Data: { Items: [{ ProductId: 1002, Quantity: 3 }] },
      });
    });

    it('returns 400 without a deviceId header and 401 for an invalid Token', async () => {
      const missing = await request(http).get('/api/v1/wishlist').expect(400);
      expectAppError(missing.body, 'Invalid request headers', [
        'deviceId header is required',
      ]);
      const invalid = await getWishlist({ token: 'not-a-jwt' }).expect(401);
      expectAppError(invalid.body, 'Invalid or expired token');
    });
  });

  describe('/api/v1/directory', () => {
    const getDirectory = (path: string) =>
      request(http).get(`/api/v1/directory/${path}`).set('deviceId', DEVICE_ID);

    it('lists the published districts in display order, then by name', async () => {
      const res = await getDirectory('districts').expect(200);

      expect(res.body).toStrictEqual({
        Data: [
          { Id: 10, Name: 'Chattogram' },
          { Id: 14, Name: 'Dhaka' },
        ],
        Message: '',
        ErrorList: [''],
      });
    });

    it('lists the published cities of a district', async () => {
      const res = await getDirectory('districts/14/cities').expect(200);

      expect(res.body).toStrictEqual({
        Data: [
          { Id: 4, Name: 'Gulshan' },
          { Id: 6, Name: 'Mirpur' },
        ],
        Message: '',
        ErrorList: [''],
      });
    });

    it('returns an empty list for a district without cities', async () => {
      const res = await getDirectory('districts/10/cities').expect(200);
      expect((res.body as { Data: unknown }).Data).toEqual([]);
    });

    it('answers 404 for an unknown or unpublished district', async () => {
      const res = await getDirectory('districts/99/cities').expect(404);
      expectAppError(res.body, 'District not found', [
        'There is no district with id 99',
      ]);
    });

    it('answers 400 for a district id that is not a positive whole number', async () => {
      const res = await getDirectory('districts/abc/cities').expect(400);
      expect(res.body).toMatchObject({ Data: null });
    });

    it('requires the deviceId header, but neither needs nor checks a Token', async () => {
      await request(http).get('/api/v1/directory/districts').expect(400);
      await getDirectory('districts').set('Token', 'not-a-jwt').expect(200);
    });
  });

  describe('/api/v1/admin/settings', () => {
    const defaults = {
      orderMinimumSubtotal: 0,
      freeShippingOverAmount: null,
      anonymousCheckoutAllowed: false,
      codAdditionalFee: 0,
    };
    const changed = {
      orderMinimumSubtotal: 300,
      freeShippingOverAmount: 2000,
      anonymousCheckoutAllowed: true,
      codAdditionalFee: 20,
    };
    const getSettings = (token?: string) => {
      const req = request(http)
        .get('/api/v1/admin/settings')
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    const putSettings = (token: string, body: object) =>
      request(http)
        .put('/api/v1/admin/settings')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send(body);
    /** Registers Jane (customer 1) and makes her an administrator. */
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };

    it('requires a Token', async () => {
      const res = await getSettings().expect(401);
      expect(res.body).toMatchObject({ success: false, statusCode: 401 });
    });

    it('refuses a registered customer with 403', async () => {
      const token = await registerCustomer();

      const res = await getSettings(token).expect(403);
      expect(res.body).toMatchObject({
        success: false,
        statusCode: 403,
        path: '/api/v1/admin/settings',
      });
      await putSettings(token, changed).expect(403);
    });

    it('returns the defaults to an administrator before anything is saved', async () => {
      const res = await getSettings(await adminToken()).expect(200);

      expect(res.body).toStrictEqual({
        success: true,
        message: 'Store settings',
        data: defaults,
        timestamp: expect.any(String) as unknown,
      });
    });

    it('PUT saves every setting, and GET then returns them', async () => {
      const token = await adminToken();

      const res = await putSettings(token, changed).expect(200);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Store settings saved',
        data: changed,
      });

      const after = await getSettings(token).expect(200);
      expect((after.body as { data: unknown }).data).toStrictEqual(changed);
    });

    it('PUT accepts null to turn free shipping off', async () => {
      const res = await putSettings(await adminToken(), {
        ...changed,
        freeShippingOverAmount: null,
      }).expect(200);
      expect(res.body).toMatchObject({
        data: { freeShippingOverAmount: null },
      });
    });

    it('PUT rejects missing, invalid and unknown settings, saving nothing', async () => {
      const token = await adminToken();

      const res = await putSettings(token, {
        orderMinimumSubtotal: -1,
        anonymousCheckoutAllowed: 'yes',
        codAdditionalFee: 1.234,
        currency: 'USD',
      }).expect(400);
      const { errors } = res.body as { errors: string[] };
      expect(res.body).toMatchObject({
        success: false,
        message: 'Validation failed',
      });
      expect(errors).toEqual(
        expect.arrayContaining([
          'property currency should not exist',
          'orderMinimumSubtotal must not be less than 0',
          'anonymousCheckoutAllowed must be a boolean value',
          'codAdditionalFee must be a number conforming to the specified constraints',
        ]),
      );
      expect(errors.some((e) => e.startsWith('freeShippingOverAmount'))).toBe(
        true,
      );

      const after = await getSettings(token).expect(200);
      expect((after.body as { data: unknown }).data).toStrictEqual(defaults);
    });

    it('applies a role change on the next request, with the same Token', async () => {
      const token = await adminToken();
      await getSettings(token).expect(200);

      customerRepository.setRoles(1, ['Registered']);
      await getSettings(token).expect(403);
    });

    it('refuses an administrator token issued before the account existed', async () => {
      const token = await adminToken();
      customerRepository.setCreatedAt(1, new Date(Date.now() + 60_000));

      const res = await getSettings(token).expect(401);
      expect(res.body).toMatchObject({
        statusCode: 401,
        message: 'Invalid or expired token',
      });
    });

    it('requires the deviceId header', async () => {
      const token = await adminToken();
      await request(http)
        .get('/api/v1/admin/settings')
        .set('Token', token)
        .expect(400);
    });

    describe('storefront and app landing groups', () => {
      const storefront = {
        shoppingCartEnabled: true,
        wishlistEnabled: false,
        returnPolicy: '14-day return',
        storeClosed: true,
      };
      const appLanding = {
        showHomepageSlider: false,
        sliderAutoPlay: true,
        sliderAutoPlayTimeout: 8,
        showFeaturedProducts: true,
        showBestsellersOnHomepage: true,
        showHomepageCategoryProducts: false,
        showManufacturers: true,
        androidVersion: '6.1.0',
        androidForceUpdate: true,
        playStoreUrl: 'https://play.google.com/store/apps/details?id=rs',
        iosVersion: '2.0',
        iosForceUpdate: false,
        appStoreUrl: '',
        logoUrl: 'https://cdn.test/logo.png',
        countryCode: 'BD',
      };
      const group = (
        method: 'get' | 'put',
        path: 'storefront' | 'app-landing' | 'address',
        token?: string,
      ) => {
        const req = request(http)
          [method](`/api/v1/admin/settings/${path}`)
          .set('deviceId', DEVICE_ID);
        return token ? req.set('Token', token) : req;
      };

      it('refuses customers without ManageSettings', async () => {
        await group('get', 'storefront').expect(401);
        const token = await registerCustomer();
        await group('get', 'storefront', token).expect(403);
        await group('put', 'app-landing', token).send(appLanding).expect(403);
      });

      it('return the defaults before anything is saved', async () => {
        const token = await adminToken();

        const front = await group('get', 'storefront', token).expect(200);
        expect(front.body).toMatchObject({
          message: 'Storefront settings',
          data: {
            shoppingCartEnabled: true,
            wishlistEnabled: true,
            returnPolicy: '7-day easy return',
            storeClosed: false,
          },
        });
        const landing = await group('get', 'app-landing', token).expect(200);
        expect(landing.body).toMatchObject({
          message: 'App landing settings',
          data: { androidVersion: '5.0.0', iosForceUpdate: true, logoUrl: '' },
        });
      });

      it('saves the address settings, which the address forms follow', async () => {
        const token = await adminToken();
        const address = {
          addressEmailEnabled: true,
          addressEmailRequired: true,
          addressPhoneEnabled: true,
          addressPhoneRequired: false,
          addressCountryEnabled: false,
          addressZipEnabled: false,
          addressZipRequired: false,
          addressStreetRequired: false,
          addressMaxPerCustomer: 3,
        };

        const before = await group('get', 'address', token).expect(200);
        expect(before.body).toMatchObject({
          message: 'Address settings',
          data: { addressPhoneRequired: true, addressMaxPerCustomer: 10 },
        });
        for (const addressMaxPerCustomer of [0, 51]) {
          await group('put', 'address', token)
            .send({ ...address, addressMaxPerCustomer })
            .expect(400);
        }
        const saved = await group('put', 'address', token)
          .send(address)
          .expect(200);
        expect(saved.body).toMatchObject({
          message: 'Address settings saved',
          data: address,
        });

        const form = await request(http)
          .get('/api/v1/directory/addressform')
          .set('deviceId', DEVICE_ID)
          .expect(200);
        expect(form.body).toMatchObject({
          Data: {
            EmailRequired: true,
            PhoneRequired: false,
            EnableCountry: false,
            ZipPostalCodeEnabled: false,
            StreetAddressRequired: false,
          },
        });
      });

      it('each PUT saves only its own group', async () => {
        const token = await adminToken();
        await putSettings(token, changed).expect(200);

        await group('put', 'storefront', token).send(storefront).expect(200);
        const res = await group('put', 'app-landing', token)
          .send(appLanding)
          .expect(200);
        expect(res.body).toMatchObject({
          message: 'App landing settings saved',
          data: appLanding,
        });

        expect(
          ((await getSettings(token).expect(200)).body as { data: unknown })
            .data,
        ).toStrictEqual(changed);
        expect(
          (
            (await group('get', 'storefront', token).expect(200)).body as {
              data: unknown;
            }
          ).data,
        ).toStrictEqual(storefront);
      });

      it('PUT app-landing rejects bad versions and non-https URLs', async () => {
        const token = await adminToken();

        const res = await group('put', 'app-landing', token)
          .send({
            ...appLanding,
            androidVersion: 'v6',
            playStoreUrl: 'http://play.test/rs',
            logoUrl: null,
            sliderAutoPlayTimeout: 0,
            countryCode: 'bangladesh',
          })
          .expect(400);
        expect((res.body as { errors: string[] }).errors).toEqual(
          expect.arrayContaining([
            'androidVersion must look like 5.0.0',
            "playStoreUrl must be an https URL or ''",
            "logoUrl must be an https URL or ''",
            'sliderAutoPlayTimeout must not be less than 1',
            "countryCode must look like +880 or BD, or be ''",
          ]),
        );
      });

      it('PUT storefront accepts null to hide the return policy', async () => {
        const res = await group('put', 'storefront', await adminToken())
          .send({ ...storefront, returnPolicy: null })
          .expect(200);
        expect(res.body).toMatchObject({ data: { returnPolicy: null } });
      });

      it('the app landing settings, the wishlist and checkout follow the saved settings', async () => {
        const token = await adminToken();
        await group('put', 'storefront', token).send(storefront).expect(200);
        await group('put', 'app-landing', token).send(appLanding).expect(200);

        const landing = await request(http)
          .get('/api/v1/home/applandingsettings')
          .set('deviceId', DEVICE_ID)
          .expect(200);
        expect(landing.body).toMatchObject({
          Data: {
            StoreClosed: true,
            WishlistEnabled: false,
            ShowHomepageSlider: false,
            AndroidVersion: '6.1.0',
            AndriodForceUpdate: true,
            LogoUrl: 'https://cdn.test/logo.png',
            CountryCode: 'BD',
          },
        });

        const wishlist = await request(http)
          .post('/api/v1/wishlist/items')
          .set('deviceId', DEVICE_ID)
          .send({ Data: { ProductId: 1001, Quantity: 1, Attributes: null } })
          .expect(400);
        expect(wishlist.body).toMatchObject({
          ErrorList: ['The wishlist is disabled'],
        });

        const checkout = await request(http)
          .post('/api/v1/checkout/summary')
          .set('deviceId', DEVICE_ID)
          .set('Token', token)
          .send({
            Data: {
              ShippingAddressId: 1,
              ShippingMethodId: 1,
              PaymentMethod: 'Payments.CashOnDelivery',
            },
          })
          .expect(503);
        expect(checkout.body).toMatchObject({
          Data: null,
          Message: 'The store is closed',
        });
      });
    });
  });

  describe('/api/v1/admin/directory', () => {
    const call = (
      method: 'get' | 'post' | 'put' | 'delete',
      path: string,
      token?: string,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/directory${path}`)
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const data = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

    it('requires a Token with ManageDirectory', async () => {
      await call('get', '/districts').expect(401);
      const token = await registerCustomer();
      const res = await call('get', '/districts', token).expect(403);
      expect(res.body).toMatchObject({
        success: false,
        statusCode: 403,
        path: '/api/v1/admin/directory/districts',
      });
    });

    it('lists every district, published or not, with its number of cities', async () => {
      const token = await adminToken();
      const res = await call('get', '/districts', token).expect(200);

      expect(res.body).toMatchObject({ success: true, message: 'Districts' });
      expect(
        data<{ items: { districtId: number; cityCount: number }[] }>(res),
      ).toMatchObject({
        items: [
          { districtId: 10, name: 'Chattogram', cityCount: 0 },
          { districtId: 99, name: 'Closed', published: false, cityCount: 0 },
          { districtId: 14, name: 'Dhaka', cityCount: 3 },
        ],
        pageNumber: 1,
        pageSize: 20,
        totalCount: 3,
        totalPages: 1,
      });

      const unpublished = await call(
        'get',
        '/districts?published=false&q=clo',
        token,
      ).expect(200);
      expect(data<{ totalCount: number }>(unpublished).totalCount).toBe(1);
    });

    it('returns a district with every city, published or not', async () => {
      const token = await adminToken();
      const res = await call('get', '/districts/14', token).expect(200);
      expect(
        data<{ cities: { name: string }[] }>(res).cities.map((c) => c.name),
      ).toEqual(['Closed', 'Gulshan', 'Mirpur']);

      await call('get', '/districts/70', token).expect(404);
    });

    it('creates districts and cities that customers can then choose', async () => {
      const token = await adminToken();

      const created = await call('post', '/districts', token)
        .send({ name: '  Gazipur ', displayOrder: 5 })
        .expect(201);
      expect(created.body).toMatchObject({
        message: 'District created',
        data: {
          name: 'Gazipur',
          published: true,
          displayOrder: 5,
          cityCount: 0,
          cities: [],
        },
      });
      const { districtId } = data<{ districtId: number }>(created);
      const city = await call('post', `/districts/${districtId}/cities`, token)
        .send({ name: 'Tongi' })
        .expect(201);
      expect(data(city)).toMatchObject({ districtId, name: 'Tongi' });

      const cities = await request(http)
        .get(`/api/v1/directory/districts/${districtId}/cities`)
        .set('deviceId', DEVICE_ID)
        .expect(200);
      expect(cities.body).toMatchObject({ Data: [{ Name: 'Tongi' }] });
    });

    it('answers 409 for a name taken in any case', async () => {
      const token = await adminToken();

      const res = await call('post', '/districts', token)
        .send({ name: 'DHAKA' })
        .expect(409);
      expect(res.body).toMatchObject({
        success: false,
        message: 'Name is already in use',
      });
      await call('post', '/districts/14/cities', token)
        .send({ name: 'mirpur' })
        .expect(409);
      // Another district may have a city of that name.
      await call('post', '/districts/10/cities', token)
        .send({ name: 'Mirpur' })
        .expect(201);
      await call('put', '/cities/4', token)
        .send({ name: 'Mirpur' })
        .expect(409);
    });

    it('validates the body', async () => {
      const res = await call('post', '/districts', await adminToken())
        .send({ name: '  ', published: 'yes', districtId: 3 })
        .expect(400);
      expect((res.body as { errors: string[] }).errors).toEqual(
        expect.arrayContaining([
          'property districtId should not exist',
          'name should not be empty',
          'published must be a boolean value',
        ]),
      );
    });

    it('hides an unpublished district from customers', async () => {
      const token = await adminToken();
      await call('put', '/districts/10', token)
        .send({ name: 'Chattogram', published: false })
        .expect(200);

      const res = await request(http)
        .get('/api/v1/directory/districts')
        .set('deviceId', DEVICE_ID)
        .expect(200);
      expect(
        (res.body as { Data: { Name: string }[] }).Data.map((d) => d.Name),
      ).toEqual(['Dhaka']);
    });

    it('deletes a place only once it is unpublished and unused', async () => {
      const token = await adminToken();
      const { shippingMethodId } = await shippingMethodRepository.create({
        name: 'Standard delivery',
        description: null,
        displayOrder: 0,
        active: true,
      });
      const rate = await shippingRateRepository.create({
        shippingMethodId,
        districtId: 14,
        cityId: 4,
        rate: 60,
      });

      const published = await call('delete', '/cities/4', token).expect(409);
      expect(published.body).toMatchObject({
        message: 'The place cannot be deleted',
      });
      await call('put', '/cities/4', token)
        .send({ name: 'Gulshan', published: false })
        .expect(200);
      const used = await call('delete', '/cities/4', token).expect(409);
      expect((used.body as { errors: string[] }).errors).toEqual([
        '1 shipping rate use city 4; keep it unpublished instead',
      ]);

      await shippingRateRepository.delete(rate.shippingRateId);
      const deleted = await call('delete', '/cities/4', token).expect(200);
      expect(deleted.body).toMatchObject({
        message: 'City deleted',
        data: null,
      });
      await call('get', '/cities/4', token).expect(404);

      // Dhaka still has cities.
      await call('put', '/districts/14', token)
        .send({ name: 'Dhaka', published: false })
        .expect(200);
      const withCities = await call('delete', '/districts/14', token).expect(
        409,
      );
      expect((withCities.body as { errors: string[] }).errors).toEqual([
        'District 14 has 2 cities; delete them first',
      ]);
      await call('delete', '/districts/99', token).expect(200);
    });

    it('imports the new places of a CSV file, after a dry run', async () => {
      const token = await adminToken();
      const upload = (query: string, csv: string) =>
        call('post', `/import${query}`, token).attach(
          'file',
          Buffer.from(csv),
          'places.csv',
        );
      const csv = 'District,Area\nDhaka,Mirpur\nDhaka,Savar\nFeni,Parshuram\n';
      const result = {
        totalRows: 3,
        districtsAdded: 1,
        areasAdded: 2,
        rowsSkipped: 1,
        newDistricts: ['Feni'],
      };

      let res = await upload('?dryRun=true', csv).expect(200);
      expect(data(res)).toEqual({ dryRun: true, ...result });
      res = await upload('', csv).expect(200);
      expect(res.body).toMatchObject({ message: 'Directory imported' });
      expect(data(res)).toEqual({ dryRun: false, ...result });
      res = await upload('', csv).expect(200);
      expect(data(res)).toMatchObject({ areasAdded: 0, rowsSkipped: 3 });

      const file = await call('get', '/export', token).expect(200);
      expect(file.headers['content-type']).toContain('text/csv');
      expect(file.text).toContain('District,Area\r\n');
      expect(file.text).toContain('Dhaka,Savar\r\n');
      expect(file.text).toContain('Feni,Parshuram\r\n');
      expect(file.text).toContain('Chattogram,\r\n');
    });

    it('refuses a bad or missing import file, saving nothing', async () => {
      await call('post', '/import').expect(401);
      const token = await adminToken();
      const res = await call('post', '/import', token)
        .attach('file', Buffer.from('District,Area\nFeni,A\n,B\n'), 'a.csv')
        .expect(400);
      expect(res.body).toMatchObject({
        message: 'The file cannot be imported',
        errors: ['Row 3: District is required'],
      });
      await call('post', '/import', token).expect(400);
      await call('post', '/import?dryRun=yes', token).expect(400);
      await call('post', '/import', token)
        .attach('file', Buffer.alloc(1024 * 1024 + 1, 'a'), 'big.csv')
        .expect(413);
      const districts = await call('get', '/districts?q=feni', token);
      expect(data<{ totalCount: number }>(districts).totalCount).toBe(0);
    });

    it('records changes in the activity log', async () => {
      const token = await adminToken();
      await call('post', '/districts', token)
        .send({ name: 'Gazipur' })
        .expect(201);

      const log = await request(http)
        .get('/api/v1/admin/activity-log')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .expect(200);
      expect(log.body).toMatchObject({
        data: {
          items: [
            {
              permission: 'ManageDirectory',
              summary: 'Create a district',
              route: '/api/v1/admin/directory/districts',
            },
          ],
        },
      });
    });
  });

  describe('/api/v1/admin/customers', () => {
    const admin = (
      method: 'get' | 'put' | 'post' | 'delete',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/customers${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    /** Registers Jane (customer 1) and makes her an administrator. */
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const summary = (customerId: number, change: object = {}) => ({
      customerId,
      email: customerId === 1 ? 'jane@example.com' : 'sam@example.com',
      firstName: customerId === 1 ? 'Jane' : 'Sam',
      lastName: janeInfo.LastName,
      phone: customerId === 1 ? janeInfo.Phone : '+8801800000000',
      roles:
        customerId === 1 ? ['Registered', 'Administrators'] : ['Registered'],
      active: true,
      lockedOut: false,
      deleted: false,
      createdAt: expect.any(String) as unknown,
      ...change,
    });
    const data = (res: { body: unknown }) =>
      (res.body as { data: Record<string, unknown> }).data;
    const samForm = {
      email: ' Sam@Example.com ',
      firstName: 'Sam',
      lastName: janeInfo.LastName,
      phone: '+880 1800-000000',
    };
    const samAddress = {
      fullName: 'Sam Roy',
      phone: '+8801800000000',
      districtId: 14,
      cityId: 6,
      streetAddress: 'House 7',
    };

    it('exports the customers that pass the filters as CSV, never passwords', async () => {
      await admin('get', '/export').expect(401);
      const token = await adminToken();

      const res = await admin(
        'get',
        '/export?role=Administrators',
        token,
      ).expect(200);

      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="customers-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      const lines = res.text.split('\r\n');
      expect(lines).toEqual([
        '\uFEFFcustomerId,email,firstName,lastName,phone,gender,dateOfBirth,districtId,cityId,newsletter,roles,active,deleted,deletedAt,createdAt',
        expect.stringMatching(/^1,jane@example\.com,Jane,/),
        '',
      ]);
      expect(lines[1]).toContain(',Registered;Administrators,true,false,,');
      expect(res.text).not.toMatch(/password|hash/i);
      expect(activityLogRepository.entries).toContainEqual(
        expect.objectContaining({
          permission: 'ManageCustomers',
          route: '/api/v1/admin/customers/export',
          query: { role: 'Administrators' },
        }),
      );

      const deleted = await admin('get', '/export?deleted=true', token).expect(
        200,
      );
      expect(deleted.text.split('\r\n')).toHaveLength(2);
      await admin('get', '/export?pageNumber=2', token).expect(400);
    });

    it('is only for customers with the ManageCustomers permission', async () => {
      await admin('get', '').expect(401);
      const token = await registerCustomer();

      const res = await admin('get', '', token).expect(403);
      expect(res.body).toMatchObject({
        success: false,
        statusCode: 403,
        path: '/api/v1/admin/customers',
      });
      await admin('put', '/1/roles', token, {
        roles: ['Registered', 'Administrators'],
      }).expect(403);
    });

    it('lists and searches customers, newest first', async () => {
      const token = await adminToken();
      await registerSam();

      let res = await admin('get', '', token).expect(200);
      expect(res.body).toMatchObject({ success: true, message: 'Customers' });
      expect(data(res)).toStrictEqual({
        items: [summary(2), summary(1)],
        pageNumber: 1,
        pageSize: 20,
        totalCount: 2,
        totalPages: 1,
      });

      for (const [query, expected] of [
        ['?q=SAM', [2]],
        ['?q=2', [2]],
        ['?role=Administrators', [1]],
        ['?active=false', []],
        ['?pageSize=1&pageNumber=2', [1]],
      ] as const) {
        res = await admin('get', query, token).expect(200);
        expect(
          (data(res).items as { customerId: number }[]).map(
            (c) => c.customerId,
          ),
        ).toEqual(expected);
      }

      res = await admin('get', '?role=Boss&pageSize=500', token).expect(400);
      expect(res.body).toMatchObject({ success: false, statusCode: 400 });
    });

    it("returns a customer's details and address book, never the password", async () => {
      const token = await adminToken();
      const samToken = await registerSam();
      await addressBook('post', '', samToken, homeAddress).expect(200);

      const res = await admin('get', '/2', token).expect(200);
      expect(res.body).toMatchObject({ success: true, message: 'Customer' });
      expect(data(res)).toStrictEqual({
        ...summary(2),
        gender: janeInfo.Gender,
        dateOfBirth: janeInfo.DateOfBirth,
        streetAddress: janeInfo.StreetAddress,
        zipPostalCode: janeInfo.ZipPostalCode,
        area: janeInfo.Area,
        districtId: null,
        cityId: null,
        newsletter: janeInfo.Newsletter,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        updatedAt: expect.any(String) as unknown,
        deletedAt: null,
        deletedEmail: null,
        deletedPhone: null,
        addresses: [
          {
            addressId: 1,
            isDefaultAddress: true,
            addressType: 1,
            fullName: 'Jane Doe',
            email: null,
            phone: '+8801700000000',
            districtId: 14,
            cityId: 6,
            streetAddress: 'House 12, Road 5',
            zipPostalCode: '1216',
            createdAt: expect.any(String) as unknown,
          },
        ],
      });

      const missing = await admin('get', '/99', token).expect(404);
      expect(missing.body).toMatchObject({
        success: false,
        statusCode: 404,
        message: 'Customer not found',
        errors: ['There is no customer with id 99'],
      });
    });

    it('sets roles, which apply on the next request', async () => {
      const token = await adminToken();
      const samToken = await registerSam();
      await admin('get', '', samToken).expect(403);

      const res = await admin('put', '/2/roles', token, {
        roles: ['Registered', 'Administrators'],
      }).expect(200);
      expect(res.body).toMatchObject({
        message: 'Roles saved',
        data: { roles: ['Registered', 'Administrators'] },
      });
      await admin('get', '', samToken).expect(200);

      for (const [customerId, roles, error] of [
        [2, ['Administrators'], 'roles must include Registered'],
        [
          1,
          ['Registered'],
          'You cannot take away your own ManageCustomers permission',
        ],
      ] as const) {
        const refused = await admin('put', `/${customerId}/roles`, token, {
          roles,
        }).expect(400);
        expect(refused.body).toMatchObject({
          message: 'The change is not allowed',
          errors: [error],
        });
      }
      await admin('put', '/2/roles', token, { roles: ['Boss'] }).expect(400);
      await admin('put', '/2/roles', token, { roles: [] }).expect(400);

      // Sam, an administrator now, may take the role from Jane.
      await admin('put', '/1/roles', samToken, {
        roles: ['Registered'],
      }).expect(200);
      await admin('get', '', token).expect(403);
    });

    it('deactivates a customer: their tokens stop working and they cannot sign in', async () => {
      const token = await adminToken();
      const samToken = await registerSam();

      let res = await admin('put', '/2/active', token, {
        active: false,
      }).expect(200);
      expect(res.body).toMatchObject({
        message: 'Customer saved',
        data: { active: false },
      });
      expectAppError(
        (await getInfo(samToken).expect(401)).body,
        'Invalid or expired token',
      );
      res = await signIn(JANE_PASSWORD, 'sam@example.com').expect(403);
      expectAppError(res.body, 'This account has been deactivated', [
        'Contact the store to reactivate your account',
      ]);
      // Without the right password, nothing is given away.
      await signIn('wrong-password', 'sam@example.com').expect(401);

      res = await admin('get', '?active=false', token).expect(200);
      expect(data(res).totalCount).toBe(1);

      await admin('put', '/2/active', token, { active: true }).expect(200);
      await signIn(JANE_PASSWORD, 'sam@example.com').expect(200);
      // Tokens from before stay signed out after reactivation.
      await getInfo(samToken).expect(401);

      res = await admin('put', '/1/active', token, { active: false }).expect(
        400,
      );
      expect(res.body).toMatchObject({
        errors: ['You cannot deactivate your own account'],
      });
    });

    it('unlocks sign-in after too many wrong passwords', async () => {
      const token = await adminToken();
      await registerSam();
      for (let i = 0; i < 5; i++) {
        await signIn('wrong-password', 'sam@example.com').expect(401);
      }
      await signIn(JANE_PASSWORD, 'sam@example.com').expect(429);
      let res = await admin('get', '/2', token).expect(200);
      expect(data(res)).toMatchObject({ lockedOut: true });

      res = await admin('post', '/2/unlock', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Customer unlocked',
        data: { lockedOut: false, failedLoginAttempts: 0, lockedUntil: null },
      });
      await signIn(JANE_PASSWORD, 'sam@example.com').expect(200);
      await admin('post', '/99/unlock', token).expect(404);
    });

    it('creates customers, with or without a password', async () => {
      const token = await adminToken();

      let res = await admin('post', '', token, {
        ...samForm,
        password: 'sam-secret',
      }).expect(201);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Customer created',
      });
      expect(data(res)).toMatchObject(summary(2));
      await signIn('sam-secret', 'sam@example.com').expect(200);

      res = await admin('post', '', token, {
        email: 'kim@example.com',
        firstName: 'Kim',
        lastName: 'Lee',
        phone: '+8801900000000',
        roles: ['Registered', 'Administrators'],
        active: false,
      }).expect(201);
      expect(data(res)).toMatchObject({
        customerId: 3,
        roles: ['Registered', 'Administrators'],
        active: false,
      });

      res = await admin('post', '', token, samForm).expect(409);
      expect(res.body).toMatchObject({
        message: 'Email is already registered',
        errors: ['email is already registered to another customer'],
      });

      res = await admin('post', '', token, {
        email: 'nope',
        phone: '12',
        roles: ['Administrators'],
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: [
          'email must be an email',
          'firstName is required',
          'lastName is required',
          'phone must be 7 to 15 digits, optionally starting with +',
          'roles must include Registered',
        ],
      });
      await admin('post', '', token, { ...samForm, password: '123' }).expect(
        400,
      );
    });

    it('edits a profile, telling the old address of a new email', async () => {
      const token = await adminToken();
      await registerSam();

      let res = await admin('put', '/2', token, {
        ...samForm,
        email: 'sam.new@example.com',
        firstName: ' Samuel ',
      }).expect(200);
      expect(res.body).toMatchObject({ message: 'Customer saved' });
      expect(data(res)).toMatchObject({
        email: 'sam.new@example.com',
        firstName: 'Samuel',
        // Fields left out are cleared, as in the app's profile form.
        streetAddress: null,
      });
      expect(queuedEmailRepository.emails).toEqual([
        expect.objectContaining({
          template: 'Customer.EmailChangedNotification',
          to: 'sam@example.com',
        }),
      ]);
      await signIn(JANE_PASSWORD, 'sam.new@example.com').expect(200);

      res = await admin('put', '/1', token, {
        ...samForm,
        email: 'jane.new@example.com',
        phone: janeInfo.Phone,
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: ['Change your own email from your account, with your password'],
      });
      res = await admin('put', '/2', token, {
        ...samForm,
        email: 'jane@example.com',
      }).expect(409);
      expect(res.body).toMatchObject({
        message: 'Email is already registered',
      });
      await admin('put', '/99', token, samForm).expect(404);
    });

    it('deletes a customer, keeping the record but freeing the email and phone', async () => {
      const token = await adminToken();
      const samToken = await registerSam();
      await addressBook('post', '', samToken, homeAddress).expect(200);

      let res = await admin('delete', '/2', token).expect(200);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Customer deleted',
        data: null,
      });
      expectAppError(
        (await getInfo(samToken).expect(401)).body,
        'Invalid or expired token',
      );
      await signIn(JANE_PASSWORD, 'sam@example.com').expect(401);

      res = await admin('get', '', token).expect(200);
      expect(data(res).totalCount).toBe(1);
      res = await admin('get', '?deleted=true', token).expect(200);
      expect(data(res).items).toEqual([
        summary(2, {
          email: null,
          phone: null,
          active: false,
          deleted: true,
        }),
      ]);
      res = await admin('get', '/2', token).expect(200);
      expect(data(res)).toMatchObject({
        deleted: true,
        deletedAt: expect.any(String) as unknown,
        deletedEmail: 'sam@example.com',
        deletedPhone: '+8801800000000',
        addresses: [],
      });

      for (const [method, path, body] of [
        ['put', '/2', samForm],
        ['put', '/2/active', { active: true }],
        ['put', '/2/password', { password: 'sam-secret' }],
        ['post', '/2/password-recovery', undefined],
        ['post', '/2/addresses', samAddress],
        ['delete', '/2', undefined],
      ] as const) {
        res = await admin(method, path, token, body).expect(409);
        expect(res.body).toMatchObject({
          message: 'The customer was deleted',
        });
      }

      // The email and phone are free for a new account.
      await registerSam();

      res = await admin('delete', '/1', token).expect(400);
      expect(res.body).toMatchObject({
        errors: ['You cannot delete your own account'],
      });
      await admin('delete', '/99', token).expect(404);
    });

    it("sets a customer's password, signing them out everywhere", async () => {
      const token = await adminToken();
      const samToken = await registerSam();

      const res = await admin('put', '/2/password', token, {
        password: 'n3w-secret',
      }).expect(200);
      expect(res.body).toMatchObject({ message: 'Password changed' });
      await getInfo(samToken).expect(401);
      await signIn(JANE_PASSWORD, 'sam@example.com').expect(401);
      await signIn('n3w-secret', 'sam@example.com').expect(200);

      await admin('put', '/1/password', token, {
        password: 'n3w-secret',
      }).expect(400);
      await admin('put', '/2/password', token, { password: '123' }).expect(400);
    });

    it('emails a password recovery link, at most one every few minutes', async () => {
      const token = await adminToken();
      await registerSam();

      let res = await admin('post', '/2/password-recovery', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Password recovery link sent',
        data: { sentTo: 'sam@example.com' },
      });
      await backgroundWork.runAll();
      expect(emailSender.sent.at(-1)).toMatchObject({ to: 'sam@example.com' });
      expect(emailSender.sent.at(-1)!.text).toMatch(
        /passwordrecovery\/confirm\?token=/,
      );

      res = await admin('post', '/2/password-recovery', token).expect(429);
      expect(res.body).toMatchObject({
        message: 'A recovery link was sent lately',
      });
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      await admin('post', '/99/password-recovery', token).expect(404);
    });

    it("manages a customer's address book", async () => {
      const token = await adminToken();
      await registerSam();

      let res = await admin('post', '/2/addresses', token, {
        ...samAddress,
        fullName: ' Sam Roy ',
        phone: '+880 1800-000000',
      }).expect(201);
      expect(res.body).toMatchObject({ message: 'Address added' });
      expect(data(res)).toStrictEqual({
        addressId: 1,
        isDefaultAddress: true,
        addressType: 1,
        ...samAddress,
        email: null,
        zipPostalCode: null,
        createdAt: expect.any(String) as unknown,
      });

      res = await admin('put', '/2/addresses/1', token, {
        ...samAddress,
        streetAddress: 'House 8',
      }).expect(200);
      expect(data(res)).toMatchObject({ streetAddress: 'House 8' });

      res = await admin('get', '/2/addresses', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Addresses',
        data: [{ addressId: 1, streetAddress: 'House 8' }],
      });
      await admin('get', '/2/addresses/1', token).expect(200);

      res = await admin('post', '/2/addresses', token, {
        ...samAddress,
        cityId: 99,
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: ['cityId must be a published city of the district'],
      });

      await admin('delete', '/2/addresses/1', token).expect(200);
      res = await admin('delete', '/2/addresses/1', token).expect(404);
      expect(res.body).toMatchObject({
        message: 'Address not found',
        errors: ['Customer 2 has no address 1'],
      });
      await admin('get', '/99/addresses', token).expect(404);
    });
  });

  describe('/api/v1/admin/shopping-carts and the customer cart views', () => {
    const call = (path: string, token?: string) => {
      const req = request(http)
        .get(`/api/v1${path}`)
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    /** Registers Jane (customer 1) and makes her an administrator. */
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const eraser = { ProductId: 1003, Quantity: 2, Attributes: null };
    const data = (res: { body: unknown }) =>
      (res.body as { data: Record<string, unknown> }).data;

    it('is only for customers with the ManageCurrentCarts permission', async () => {
      await call('/admin/shopping-carts?shoppingCartType=ShoppingCart').expect(
        401,
      );
      const token = await registerCustomer();
      await call(
        '/admin/shopping-carts?shoppingCartType=ShoppingCart',
        token,
      ).expect(403);
    });

    it("lists customers' and guests' carts, priced now, without full device ids", async () => {
      const token = await adminToken();
      await addToCart(eraser, { token }).expect(200);
      await addToCart(eraser, { deviceId: 'guest-device-123456' }).expect(200);

      let res = await call(
        '/admin/shopping-carts?shoppingCartType=ShoppingCart',
        token,
      ).expect(200);
      expect(res.body).toMatchObject({ message: 'Shopping carts' });
      expect(data(res)).toMatchObject({ totalCount: 2, totalPages: 1 });
      const items = data(res).items as Record<string, unknown>[];
      expect(items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerType: 'customer',
            customerId: 1,
            customerEmail: 'jane@example.com',
            customerName: `Jane ${janeInfo.LastName}`,
            deviceIdHint: null,
            lineCount: 1,
            totalQuantity: 2,
            subTotal: 30,
          }),
          expect.objectContaining({
            ownerType: 'guest',
            customerId: null,
            deviceIdHint: 'gues…3456',
          }),
        ]),
      );
      expect(items[0].lines).toEqual([
        {
          lineId: expect.any(String) as unknown,
          productId: 1003,
          productName: 'Dust-Free Eraser',
          sku: 'ER-DF',
          attributeInfo: '',
          quantity: 2,
          unitPrice: 15,
          subTotal: 30,
          warnings: [],
          createdAt: expect.any(String) as unknown,
          updatedAt: expect.any(String) as unknown,
        },
      ]);
      expect(JSON.stringify(res.body)).not.toContain('guest-device-123456');

      for (const [query, owners] of [
        ['&ownerType=guest', [null]],
        ['&ownerType=customer', [1]],
        ['&customerId=1', [1]],
        ['&productId=1001', []],
        ['&updatedFrom=2099-01-01', []],
      ] as const) {
        res = await call(
          `/admin/shopping-carts?shoppingCartType=ShoppingCart${query}`,
          token,
        ).expect(200);
        expect(
          (data(res).items as { customerId: number | null }[]).map(
            (i) => i.customerId,
          ),
        ).toEqual(owners);
      }

      res = await call(
        '/admin/shopping-carts?shoppingCartType=Wishlist',
        token,
      ).expect(200);
      expect(data(res).totalCount).toBe(0);

      await call('/admin/shopping-carts', token).expect(400);
      res = await call(
        '/admin/shopping-carts?shoppingCartType=ShoppingCart&customerId=1&ownerType=guest',
        token,
      ).expect(400);
      expect(res.body).toMatchObject({
        errors: ['customerId names a customer; leave out ownerType=guest'],
      });
    });

    it("shows a customer's cart and wishlist on the customer admin", async () => {
      const token = await adminToken();
      await addToCart(eraser, { token }).expect(200);

      let res = await call('/admin/customers/1/cart', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Shopping cart',
        data: { customerId: 1, lineCount: 1, subTotal: 30 },
      });

      res = await call('/admin/customers/1/wishlist', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Wishlist',
        data: {
          ownerType: 'customer',
          customerId: 1,
          customerEmail: 'jane@example.com',
          lineCount: 0,
          subTotal: 0,
          updatedAt: null,
          lines: [],
        },
      });
      await call('/admin/customers/99/cart', token).expect(404);
    });
  });

  describe('/api/v1/admin/maintenance', () => {
    const call = (
      method: 'get' | 'post',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/maintenance${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const eraser = { ProductId: 1003, Quantity: 1, Attributes: null };

    it('is only for customers with the ManageMaintenance permission', async () => {
      await call('get', '/system-info').expect(401);
      const token = await registerCustomer();
      await call('get', '/system-info', token).expect(403);
      await call('post', '/delete-guest-carts', token, {
        olderThanDays: 7,
      }).expect(403);
    });

    it("deletes guests' old carts and keeps customers' and recent ones", async () => {
      const token = await adminToken();
      await addToCart(eraser, { token }).expect(200);
      await addToCart(eraser, { deviceId: 'old-guest-device' }).expect(200);
      await addToCart(eraser, { deviceId: 'new-guest-device' }).expect(200);
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
      shoppingCartRepository.touchOwner('guest:old-guest-device', tenDaysAgo);
      shoppingCartRepository.touchOwner('customer:1', tenDaysAgo);

      const res = await call('post', '/delete-guest-carts', token, {
        olderThanDays: 7,
      }).expect(200);
      expect(res.body).toMatchObject({
        message: 'Guest carts deleted',
        data: { deletedLines: 1 },
      });

      const left = await request(http)
        .get('/api/v1/admin/shopping-carts?shoppingCartType=ShoppingCart')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .expect(200);
      expect(
        (
          left.body as {
            data: { items: { deviceIdHint: string | null }[] };
          }
        ).data.items.map((i) => i.deviceIdHint),
      ).toEqual(expect.arrayContaining([null, 'new-…vice']));

      for (const olderThanDays of [0, 31, 'x']) {
        await call('post', '/delete-guest-carts', token, {
          olderThanDays,
        }).expect(400);
      }
    });

    it('reports system information, and no secret', async () => {
      const token = await adminToken();

      const res = await call('get', '/system-info', token).expect(200);
      expect(res.body).toMatchObject({
        success: true,
        message: 'System information',
        data: {
          application: 'Rs Stationers',
          environment: 'test',
          nodeVersion: process.version,
          database: { mongoVersion: '8.0.4', replicaSet: true },
          features: {
            email: true,
            websiteUrl: true,
            storeOwnerEmail: true,
            cronJobs: true,
            pictureUploads: false,
            swagger: true,
          },
        },
      });
      expect(
        (res.body as { data: { serverTimeDhaka: string } }).data
          .serverTimeDhaka,
      ).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
      const text = JSON.stringify(res.body);
      for (const secret of [
        'mongodb://',
        'e2e-test-secret',
        'e2e-cron-secret',
        'smtp.rsstationers.test',
        'owner@rsstationers.test',
      ]) {
        expect(text).not.toContain(secret);
      }
    });
  });

  describe('/api/v1/admin/topics and /api/v1/topics', () => {
    const admin = (
      method: 'get' | 'post' | 'put' | 'delete',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/topics${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    const topics = (path: string) =>
      request(http).get(`/api/v1/topics${path}`).set('deviceId', DEVICE_ID);
    const adminData = (res: { body: unknown }) =>
      (res.body as { data: Record<string, unknown> }).data;
    /** Registers Jane (customer 1) and makes her an administrator. */
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const seedDefaults = () =>
      app.get(TopicAdminService).insertMissingDefaults();

    it('is only for customers with the ManageContent permission', async () => {
      await admin('get', '').expect(401);
      const token = await registerCustomer();
      await admin('get', '', token).expect(403);
      await admin('post', '', token, {
        systemName: 'Help',
        title: 'Help',
      }).expect(403);
      await admin('put', '/1', token, {
        systemName: 'Help',
        title: 'Help',
      }).expect(403);
      await admin('delete', '/1', token).expect(403);
    });

    it('creates, edits, lists and deletes topics, sanitizing their bodies', async () => {
      const token = await adminToken();

      let res = await admin('post', '', token, {
        systemName: 'Help',
        title: 'Help & FAQ',
        body: '<p onclick="steal()">Ask us<script>steal()</script></p>',
        includeInFooter: true,
        displayOrder: 2,
      }).expect(201);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Topic created',
        data: {
          topicId: 1,
          systemName: 'Help',
          title: 'Help & FAQ',
          seName: 'help-faq',
          body: '<p>Ask us</p>',
          published: true,
          includeInFooter: true,
          includeInTopMenu: false,
          displayOrder: 2,
          system: false,
          metaTitle: null,
        },
      });

      // The same title gets the next free seName.
      res = await admin('post', '', token, {
        systemName: 'Faq',
        title: 'Help & FAQ',
      }).expect(201);
      expect(adminData(res)).toMatchObject({
        topicId: 2,
        seName: 'help-faq-2',
      });

      res = await admin('post', '', token, {
        systemName: 'HELP',
        title: 'Other',
      }).expect(409);
      expect(res.body).toMatchObject({
        message: 'The topic cannot be saved',
        errors: ['Another topic has the systemName HELP'],
      });
      res = await admin('post', '', token, {
        systemName: 'Other',
        title: 'Other',
        seName: 'Help FAQ',
      }).expect(409);
      expect(res.body).toMatchObject({
        errors: ['Another topic has the seName help-faq'],
      });
      res = await admin('post', '', token, {
        systemName: '1st',
        title: '***',
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: [
          'systemName must start with a letter and hold only letters, digits, _, . or -',
        ],
      });
      res = await admin('post', '', token, {
        systemName: 'Stars',
        title: '***',
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: ['seName must contain a letter or a digit'],
      });

      // Without a seName, an edited topic keeps its own.
      res = await admin('put', '/1', token, {
        systemName: 'Help',
        title: 'Questions',
        metaTitle: '  ',
      }).expect(200);
      expect(adminData(res)).toMatchObject({
        title: 'Questions',
        seName: 'help-faq',
        body: '',
        includeInFooter: false,
        metaTitle: null,
      });

      res = await admin('get', '?q=faq', token).expect(200);
      expect(adminData(res)).toMatchObject({
        totalCount: 1,
        items: [{ topicId: 2, systemName: 'Faq' }],
      });
      expect(adminData(res).items).toEqual([
        expect.not.objectContaining({ body: expect.anything() as unknown }),
      ]);

      await admin('delete', '/2', token).expect(200);
      await admin('get', '/2', token).expect(404);
      await admin('delete', '/2', token).expect(404);
      await admin('put', '/2', token, { systemName: 'Faq', title: 'x' }).expect(
        404,
      );
    });

    it('keeps the system topics, which seeding adds only once', async () => {
      const token = await adminToken();
      await admin('post', '', token, {
        systemName: 'aboutus',
        title: 'Our story',
      }).expect(201);

      // AboutUs exists already, ignoring case.
      await expect(seedDefaults()).resolves.toEqual([
        'ShippingInfo',
        'ReturnPolicy',
        'PrivacyInfo',
        'ConditionsOfUse',
      ]);
      await expect(seedDefaults()).resolves.toEqual([]);

      const res = await admin('get', '?pageSize=50', token).expect(200);
      const shipping = (
        adminData(res).items as { systemName: string; topicId: number }[]
      ).find((topic) => topic.systemName === 'ShippingInfo')!;
      expect(shipping).toMatchObject({
        system: true,
        seName: 'shipping-information',
      });

      let refused = await admin('delete', `/${shipping.topicId}`, token).expect(
        409,
      );
      expect(refused.body).toMatchObject({
        message: 'A system topic cannot change that',
        errors: [
          `Topic ${shipping.topicId} is a system topic; unpublish it instead`,
        ],
      });
      refused = await admin('put', `/${shipping.topicId}`, token, {
        systemName: 'Shipping',
        title: 'Shipping',
      }).expect(409);
      expect(refused.body).toMatchObject({
        errors: [
          `Topic ${shipping.topicId} is a system topic; its systemName stays ShippingInfo`,
        ],
      });
      await admin('put', `/${shipping.topicId}`, token, {
        systemName: 'ShippingInfo',
        title: 'Delivery',
        published: false,
      }).expect(200);
    });

    it('shows published topics to the site and the apps in the mobile envelope', async () => {
      await topics('').unset('deviceId').expect(400);
      await seedDefaults();

      let res = await topics('').expect(200);
      expect(res.body).toEqual({
        Data: [
          expect.objectContaining({
            SystemName: 'AboutUs',
            SeName: 'about-us',
          }),
          expect.objectContaining({ SystemName: 'ShippingInfo' }),
          expect.objectContaining({ SystemName: 'ReturnPolicy' }),
          expect.objectContaining({ SystemName: 'PrivacyInfo' }),
          expect.objectContaining({ SystemName: 'ConditionsOfUse' }),
        ],
        Message: '',
        ErrorList: [''],
      });
      expect((res.body as { Data: unknown[] }).Data[0]).toEqual({
        Id: 1,
        SystemName: 'AboutUs',
        Title: 'About us',
        SeName: 'about-us',
        IncludeInFooter: true,
        IncludeInTopMenu: false,
        DisplayOrder: 1,
      });

      res = await topics('/aboutUS').expect(200);
      expect(res.body).toEqual({
        Data: {
          Id: 1,
          SystemName: 'AboutUs',
          Title: 'About us',
          Body: expect.stringContaining('About us') as unknown,
          SeName: 'about-us',
          MetaTitle: null,
          MetaDescription: null,
          MetaKeywords: null,
        },
        Message: '',
        ErrorList: [''],
      });
      res = await topics('/sename/about-us').expect(200);
      expect(res.body).toMatchObject({ Data: { SystemName: 'AboutUs' } });

      // Unpublished topics are hidden.
      const token = await adminToken();
      await admin('put', '/1', token, {
        systemName: 'AboutUs',
        title: 'About us',
        published: false,
      }).expect(200);
      res = await topics('/AboutUs').expect(404);
      expectAppError(res.body, 'Topic not found', [
        'There is no published topic with the system name AboutUs',
      ]);
      await topics('/sename/about-us').expect(404);
      res = await topics('').expect(200);
      expect((res.body as { Data: unknown[] }).Data).toHaveLength(4);
    });
  });

  describe('/api/v1/admin/home-sliders and /api/v1/home/sliders', () => {
    const admin = (
      method: 'get' | 'post' | 'put' | 'delete',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/home-sliders${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    const showing = () =>
      request(http).get('/api/v1/home/sliders').set('deviceId', DEVICE_ID);
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const PICTURE = 'https://cdn.test/slides/back-to-school.jpg';
    const slide = (change: object = {}) => ({ pictureUrl: PICTURE, ...change });
    const DAY = 24 * 60 * 60 * 1000;

    it('is only for customers with the ManageContent permission', async () => {
      await admin('get', '').expect(401);
      const token = await registerCustomer();
      await admin('get', '', token).expect(403);
      await admin('post', '', token, slide()).expect(403);
      await admin('delete', '/1', token).expect(403);
    });

    it('saves slides whose link fits their type and leads to an item that exists', async () => {
      const token = await adminToken();
      const refused = async (body: object, errors: string[]) => {
        const res = await admin('post', '', token, body).expect(400);
        expect(res.body).toMatchObject({ errors });
      };

      await refused({ pictureUrl: 'http://cdn.test/a.jpg' }, [
        'pictureUrl must be an https URL',
      ]);
      await refused(slide({ linkType: 'Product' }), [
        'entityId is required for a Product link',
      ]);
      await refused(slide({ linkType: 'Url', entityId: 4 }), [
        'entityId is only for Product, Category, Manufacturer and Topic links',
        'url is required for a Url link',
      ]);
      await refused(slide({ url: 'https://example.com' }), [
        'url is only for a Url link',
      ]);
      await refused(
        slide({
          startDate: '2026-12-10T00:00:00Z',
          endDate: '2026-12-01T00:00:00Z',
        }),
        ['endDate must be after startDate'],
      );
      await refused(slide({ linkType: 'Product', entityId: 9999 }), [
        'entityId: there is no product 9999',
      ]);
      await refused(slide({ linkType: 'Topic', entityId: 1 }), [
        'entityId: there is no topic 1',
      ]);

      let res = await admin(
        'post',
        '',
        token,
        slide({
          title: '  Back to school ',
          linkType: 'Category',
          entityId: 4,
          displayOrder: 2,
        }),
      ).expect(201);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Slide created',
        data: {
          sliderId: 1,
          pictureUrl: PICTURE,
          mobilePictureUrl: null,
          title: 'Back to school',
          linkType: 'Category',
          entityId: 4,
          url: null,
          displayOrder: 2,
          published: true,
          startDate: null,
          endDate: null,
        },
      });
      await admin('post', '', token, slide({ displayOrder: 1 })).expect(201);

      res = await admin('get', '', token).expect(200);
      expect(
        (res.body as { data: { sliderId: number }[] }).data.map(
          (s) => s.sliderId,
        ),
      ).toEqual([2, 1]);

      res = await admin(
        'put',
        '/1',
        token,
        slide({
          linkType: 'Url',
          url: 'https://example.com/offers',
        }),
      ).expect(200);
      expect(res.body).toMatchObject({
        message: 'Slide saved',
        data: {
          linkType: 'Url',
          entityId: null,
          url: 'https://example.com/offers',
          displayOrder: 0,
        },
      });
      await admin('put', '/9', token, slide()).expect(404);

      await admin('delete', '/1', token).expect(200);
      await admin('get', '/1', token).expect(404);
      await admin('delete', '/1', token).expect(404);
    });

    it('shows the published slides of now, leaving out those that lead to hidden items', async () => {
      const token = await adminToken();
      const now = Date.now();
      const post = (body: object) =>
        admin('post', '', token, slide(body)).expect(201);
      await post({ title: 'Sneakers', linkType: 'Product', entityId: 1001 });
      await post({
        title: 'Notebooks',
        linkType: 'Category',
        entityId: 4,
        mobilePictureUrl: 'https://cdn.test/m.jpg',
      });
      await post({ title: 'Bata', linkType: 'Manufacturer', entityId: 5 });
      await post({
        title: 'Offers',
        linkType: 'Url',
        url: 'https://example.com/offers',
      });
      // Left out: hidden category, unpublished, not started, ended.
      await post({ title: 'Old stock', linkType: 'Category', entityId: 7 });
      await post({ title: 'Draft', published: false });
      await post({
        title: 'Soon',
        startDate: new Date(now + DAY).toISOString(),
      });
      await post({
        title: 'Over',
        startDate: new Date(now - 2 * DAY).toISOString(),
        endDate: new Date(now - DAY).toISOString(),
      });

      let res = await showing().expect(200);
      expect(res.body).toEqual({
        Data: {
          IsEnabled: true,
          AutoPlay: true,
          AutoPlayTimeout: 5,
          Sliders: [
            {
              Id: 1,
              PictureUrl: PICTURE,
              MobilePictureUrl: PICTURE,
              Title: 'Sneakers',
              LinkType: 'Product',
              EntityId: 1001,
              SeName: 'classic-canvas-sneaker',
              Url: null,
            },
            expect.objectContaining({
              Title: 'Notebooks',
              MobilePictureUrl: 'https://cdn.test/m.jpg',
              SeName: 'notebooks',
            }),
            expect.objectContaining({ Title: 'Bata', SeName: 'bata' }),
            expect.objectContaining({
              Title: 'Offers',
              LinkType: 'Url',
              EntityId: null,
              SeName: null,
              Url: 'https://example.com/offers',
            }),
          ],
        },
        Message: '',
        ErrorList: [''],
      });

      // Unpublishing the product hides its slide.
      await request(http)
        .put('/api/v1/admin/products/1001/published')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send({ published: false })
        .expect(200);
      res = await showing().expect(200);
      expect(
        (
          res.body as { Data: { Sliders: { Title: string }[] } }
        ).Data.Sliders.map((s) => s.Title),
      ).toEqual(['Notebooks', 'Bata', 'Offers']);
    });
  });

  describe('/api/v1/admin/message-templates', () => {
    const SHIPPED = 'ShipmentSent.CustomerNotification';
    const RECOVERY = 'Customer.PasswordRecovery';
    const admin = (
      method: 'get' | 'post' | 'put' | 'delete',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/message-templates${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const shipped = (change: object = {}) => ({
      subject: 'Order %Order.OrderNumber% is on its way',
      body: '<p>Hi %Order.CustomerFirstName%</p>\n%Order.Products%',
      ...change,
    });

    it('is only for customers with the ManageMessageTemplates permission', async () => {
      await admin('get', '').expect(401);
      const token = await registerCustomer();
      await admin('get', '', token).expect(403);
      await admin('get', `/${SHIPPED}`, token).expect(403);
      await admin('put', `/${SHIPPED}`, token, shipped()).expect(403);
      await admin('delete', `/${SHIPPED}`, token).expect(403);
      await admin('post', `/${SHIPPED}/preview`, token, shipped()).expect(403);
    });

    it('lists every email, then shows the starter and the tokens of one', async () => {
      const token = await adminToken();

      let res = await admin('get', '', token).expect(200);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Message templates',
      });
      expect(
        (res.body as { data: { name: string }[] }).data.map((t) => t.name),
      ).toEqual([
        'OrderPlaced.CustomerNotification',
        'OrderPlaced.StoreOwnerNotification',
        SHIPPED,
        'ShipmentDelivered.CustomerNotification',
        'OrderCancelled.CustomerNotification',
        'OrderReturned.CustomerNotification',
        RECOVERY,
        'Customer.EmailChangedNotification',
      ]);
      expect((res.body as { data: object[] }).data[0]).toMatchObject({
        customized: false,
        isActive: false,
        subject: 'Order %Order.OrderNumber% received',
      });

      res = await admin('get', `/${RECOVERY}`, token).expect(200);
      expect(res.body).toMatchObject({
        data: {
          name: RECOVERY,
          template: null,
          default: { subject: 'Reset your %Store.Name% password' },
          tokens: expect.arrayContaining([
            expect.objectContaining({
              token: '%Customer.PasswordRecoveryURL%',
              bodyOnly: true,
              required: true,
            }),
          ]) as unknown,
        },
      });
      await admin('get', '/Nope', token).expect(404);
    });

    it('refuses templates with unknown tokens, a secret in the subject or no recovery link', async () => {
      const token = await adminToken();

      let res = await admin(
        'put',
        `/${SHIPPED}`,
        token,
        shipped({ body: '<p>%Order.Nope%</p>' }),
      ).expect(400);
      expect(res.body).toMatchObject({
        message: 'The message template is not valid',
        errors: [`body: %Order.Nope% is not a token of ${SHIPPED}`],
      });
      res = await admin(
        'put',
        `/${SHIPPED}`,
        token,
        shipped({ subject: '%Order.Products%' }),
      ).expect(400);
      expect(res.body).toMatchObject({
        errors: ['subject: %Order.Products% may only be in the body'],
      });
      res = await admin('put', `/${RECOVERY}`, token, {
        subject: 'Reset',
        body: '<p>Hi</p>',
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: ['body: must show %Customer.PasswordRecoveryURL%'],
      });
      res = await admin('put', `/${RECOVERY}`, token, {
        subject: '%Customer.PasswordRecoveryURL%',
        body: '<a href="%Customer.PasswordRecoveryURL%">Reset</a>',
      }).expect(400);
      expect(res.body).toMatchObject({
        errors: [
          'subject: %Customer.PasswordRecoveryURL% may only be in the body',
        ],
      });
      res = await admin(
        'put',
        `/${SHIPPED}`,
        token,
        shipped({ subject: 'two\nlines' }),
      ).expect(400);
      expect(res.body).toMatchObject({ errors: ['subject must be one line'] });
      await admin(
        'put',
        `/${SHIPPED}`,
        token,
        shipped({ body: '<script>x()</script>' }),
      ).expect(400);
      await admin('put', '/Nope', token, shipped()).expect(404);
      expect(await messageTemplateRepository.findAll()).toEqual([]);
    });

    it('saves a sanitized template, previews it without logging, and reverts it', async () => {
      const token = await adminToken();

      let res = await admin(
        'put',
        `/${SHIPPED}`,
        token,
        shipped({
          body: '<p onclick="x()">Hi %Order.CustomerFirstName%</p><script>x()</script>',
        }),
      ).expect(200);
      expect(res.body).toMatchObject({
        message: 'Message template saved',
        data: {
          template: {
            subject: 'Order %Order.OrderNumber% is on its way',
            body: '<p>Hi %Order.CustomerFirstName%</p>',
            isActive: true,
          },
        },
      });
      res = await admin('get', '', token).expect(200);
      expect(res.body).toMatchObject({
        data: expect.arrayContaining([
          expect.objectContaining({
            name: SHIPPED,
            customized: true,
            isActive: true,
          }),
        ]) as unknown,
      });

      const logged = activityLogRepository.entries.length;
      res = await admin('post', `/${SHIPPED}/preview`, token, shipped()).expect(
        200,
      );
      expect(res.body).toMatchObject({
        message: 'Message template preview',
        data: {
          subject: 'Order RS-000123 is on its way',
          text: expect.stringContaining('Total: tk 3,320.00') as unknown,
          html: expect.stringContaining('<table') as unknown,
        },
      });
      await admin(
        'post',
        `/${SHIPPED}/preview`,
        token,
        shipped({ body: '<p>%Order.Nope%</p>' }),
      ).expect(400);
      expect(activityLogRepository.entries).toHaveLength(logged);

      res = await admin('delete', `/${SHIPPED}`, token).expect(200);
      expect(res.body).toMatchObject({ data: { template: null } });
      expect(activityLogRepository.entries.at(-1)).toMatchObject({
        method: 'DELETE',
        permission: 'ManageMessageTemplates',
      });
      // Reverting again changes nothing.
      await admin('delete', `/${SHIPPED}`, token).expect(200);
    });

    it('words the password recovery email, keeping the link out of the stored record', async () => {
      const token = await adminToken();
      await admin('put', `/${RECOVERY}`, token, {
        subject: 'Your %Store.Name% reset link',
        body: '<p>Hello %Customer.FirstName%</p><p><a href="%Customer.PasswordRecoveryURL%">Choose a password</a></p>',
      }).expect(200);

      await request(http)
        .post('/api/v1/customer/passwordrecovery')
        .set('deviceId', DEVICE_ID)
        .send({ Data: { Email: 'jane@example.com' } })
        .expect(200);
      await backgroundWork.runAll();

      const sent = emailSender.sent.at(-1)!;
      expect(sent.subject).toBe('Your Rs Stationers reset link');
      expect(sent.text).toMatch(
        /Hello Jane\n\nChoose a password: .*passwordrecovery\/confirm\?token=[A-Za-z0-9_-]{43}/,
      );
      expect(JSON.stringify(queuedEmailRepository.emails)).not.toMatch(
        /token=[A-Za-z0-9_-]{43}/,
      );
      expect(queuedEmailRepository.emails[0]).toMatchObject({
        subject: 'Your Rs Stationers reset link',
        redacted: true,
      });
    });
  });

  describe('/api/v1/admin/reports', () => {
    const call = (path: string, token?: string) => {
      const req = request(http)
        .get(`/api/v1/admin/reports${path}`)
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };

    it('is only for customers with the ViewReports permission', async () => {
      await call('/dashboard').expect(401);
      const token = await registerCustomer();
      for (const path of [
        '/dashboard',
        '/orders/by-status',
        '/orders/over-time',
        '/orders/incomplete',
        '/customers/over-time',
        '/bestsellers',
        '/products/low-stock',
        '/products/never-purchased',
        '/sales-by-district',
        '/top-customers',
      ]) {
        await call(path, token).expect(403);
      }
    });

    it('shows today at a glance', async () => {
      const token = await adminToken();
      vi.spyOn(reportRepository, 'orderTotals').mockResolvedValue({
        count: 2,
        total: 6640,
      });
      vi.spyOn(reportRepository, 'countLowStock').mockResolvedValue(3);
      vi.spyOn(reportRepository, 'latestOrders').mockResolvedValue([
        placedOrder(),
      ]);

      const res = await call('/dashboard', token).expect(200);

      expect(res.body).toMatchObject({
        success: true,
        message: 'Dashboard',
        data: {
          today: { orderCount: 2, orderTotal: 6640 },
          pendingOrders: 0,
          unpaidOrders: 0,
          notYetShippedOrders: 0,
          newCustomersToday: 0,
          lowStockProducts: 3,
          lowStockThreshold: 5,
          latestOrders: [
            expect.objectContaining({
              orderId: 7,
              customOrderNumber: 'RS-000007',
              orderTotal: 3320,
            }),
          ],
        },
      });
    });

    it('lists every period of the range, empty ones too', async () => {
      const token = await adminToken();
      const overTime = vi
        .spyOn(reportRepository, 'ordersOverTime')
        .mockResolvedValue([
          {
            start: new Date('2026-03-01T00:00:00+06:00'),
            count: 4,
            total: 1200,
          },
        ]);

      const res = await call(
        '/orders/over-time?period=month&createdFrom=2026-01-01&createdTo=2026-12-31&orderStatus=Complete',
        token,
      ).expect(200);

      expect(overTime).toHaveBeenCalledWith(
        expect.objectContaining({
          createdFrom: new Date('2026-01-01T00:00:00.000+06:00'),
          createdTo: new Date('2026-12-31T23:59:59.999+06:00'),
          orderStatus: 'Complete',
        }),
        'month',
      );
      const data = (
        res.body as {
          data: {
            items: { label: string; orderCount: number }[];
            orderCount: number;
          };
        }
      ).data;
      expect(data.items.map((i) => i.label)).toEqual([
        '2026-01',
        '2026-02',
        '2026-03',
        '2026-04',
        '2026-05',
        '2026-06',
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
        '2026-12',
      ]);
      expect(data.items[2]).toMatchObject({ label: '2026-03', orderCount: 4 });
      expect(data.orderCount).toBe(4);
    });

    it('refuses a bad period, a backwards range and too many periods', async () => {
      const token = await adminToken();

      for (const query of [
        'period=hour',
        'createdFrom=2026-12-05&createdTo=2026-12-01',
        'createdFrom=2026-02-30',
        'createdFrom=2020-01-01&createdTo=2026-12-31',
      ]) {
        const res = await call(`/orders/over-time?${query}`, token).expect(400);
        expect(res.body).toMatchObject({ success: false });
      }
      await call(
        '/customers/over-time?period=week&createdFrom=2020-01-01&createdTo=2026-12-31',
        token,
      ).expect(200);
    });

    it('passes the filters, order and page to the bestsellers', async () => {
      const token = await adminToken();
      const bestsellers = vi
        .spyOn(reportRepository, 'bestsellers')
        .mockResolvedValue({
          items: [
            {
              productId: 1003,
              productName: 'Dust-Free Eraser',
              quantity: 9,
              amount: 135,
            },
          ],
          totalCount: 6,
        });

      const res = await call(
        '/bestsellers?orderBy=amount&pageSize=5&pageNumber=2&paymentStatus=Paid',
        token,
      ).expect(200);

      expect(bestsellers).toHaveBeenCalledWith(
        expect.objectContaining({ paymentStatus: 'Paid' }),
        'amount',
        { pageNumber: 2, pageSize: 5 },
      );
      expect(res.body).toMatchObject({
        message: 'Bestsellers',
        data: { pageNumber: 2, pageSize: 5, totalCount: 6, totalPages: 2 },
      });
      await call('/bestsellers?orderBy=price', token).expect(400);
      await call('/top-customers?orderBy=amount', token).expect(400);
      await call('/products/low-stock?threshold=-1', token).expect(400);
    });

    it('answers the other reports with an empty store', async () => {
      const token = await adminToken();

      const byStatus = await call('/orders/by-status', token).expect(200);
      expect(
        (byStatus.body as { data: { statuses: unknown[] } }).data.statuses,
      ).toHaveLength(5);
      await call('/orders/incomplete', token).expect(200);
      const lowStock = await call(
        '/products/low-stock?threshold=0',
        token,
      ).expect(200);
      expect(lowStock.body).toMatchObject({
        data: { items: [], threshold: 0, totalCount: 0 },
      });
      await call('/products/never-purchased', token).expect(200);
      const districts = await call('/sales-by-district', token).expect(200);
      expect(districts.body).toMatchObject({ data: [] });
      await call('/top-customers', token).expect(200);
    });
  });

  describe('/api/v1/admin/shipping', () => {
    const shippingAdmin = (
      method: 'get' | 'post' | 'put' | 'delete',
      path: string,
      token?: string,
      body?: object,
    ) => {
      const req = request(http)
        [method](`/api/v1/admin/shipping${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      return body === undefined ? req : req.send(body);
    };
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const data = (res: { body: unknown }) =>
      (res.body as { data: unknown }).data;
    const anyDate = expect.any(String) as unknown;

    it('is only for customers with the ManageShipping permission', async () => {
      await shippingAdmin('get', '/methods').expect(401);
      const token = await registerCustomer();

      await shippingAdmin('get', '/methods', token).expect(403);
      await shippingAdmin('post', '/rates', token, {
        shippingMethodId: 1,
        districtId: null,
        cityId: null,
        rate: 0,
      }).expect(403);
    });

    it('creates, lists, edits and deletes shipping methods', async () => {
      const token = await adminToken();

      let res = await shippingAdmin('post', '/methods', token, {
        name: ' Standard delivery ',
        description: '2 to 4 days',
      }).expect(201);
      expect(res.body).toMatchObject({
        success: true,
        message: 'Shipping method created',
      });
      expect(data(res)).toStrictEqual({
        shippingMethodId: 1,
        name: 'Standard delivery',
        description: '2 to 4 days',
        displayOrder: 0,
        active: true,
        createdAt: anyDate,
      });
      await shippingAdmin('post', '/methods', token, {
        name: 'Express delivery',
        displayOrder: -1,
      }).expect(201);

      res = await shippingAdmin('get', '/methods', token).expect(200);
      expect(
        (data(res) as { name: string }[]).map((method) => method.name),
      ).toEqual(['Express delivery', 'Standard delivery']);

      res = await shippingAdmin('put', '/methods/1', token, {
        name: 'Standard',
        active: false,
      }).expect(200);
      expect(data(res)).toMatchObject({
        name: 'Standard',
        description: null,
        active: false,
      });

      await shippingAdmin('post', '/rates', token, {
        shippingMethodId: 2,
        districtId: null,
        cityId: null,
        rate: 200,
      }).expect(201);
      res = await shippingAdmin('delete', '/methods/2', token).expect(200);
      expect(res.body).toMatchObject({
        message: 'Shipping method deleted',
        data: null,
      });
      await shippingAdmin('get', '/methods/2', token).expect(404);
      res = await shippingAdmin('get', '/rates', token).expect(200);
      expect(data(res)).toMatchObject({ items: [], totalCount: 0 });

      res = await shippingAdmin('post', '/methods', token, { name: '' }).expect(
        400,
      );
      expect(res.body).toMatchObject({ success: false, statusCode: 400 });
    });

    it('sets rates by default, district and city, one per method and place, used by the estimate', async () => {
      const token = await adminToken();
      await shippingAdmin('post', '/methods', token, {
        name: 'Standard delivery',
        description: '2 to 4 days',
      }).expect(201);
      const rate = (
        districtId: number | null,
        cityId: number | null,
        amount: number,
      ) =>
        shippingAdmin('post', '/rates', token, {
          shippingMethodId: 1,
          districtId,
          cityId,
          rate: amount,
        });

      let res = await rate(null, null, 120).expect(201);
      expect(res.body).toMatchObject({ message: 'Shipping rate created' });
      expect(data(res)).toStrictEqual({
        shippingRateId: 1,
        shippingMethodId: 1,
        districtId: null,
        cityId: null,
        rate: 120,
        createdAt: anyDate,
      });
      await rate(14, null, 60).expect(201);
      await rate(14, 6, 40).expect(201);

      res = await rate(14, null, 70).expect(409);
      expect(res.body).toMatchObject({
        message: 'The place already has a rate',
        errors: ['Shipping method 1 already has a rate for district 14'],
      });
      res = await shippingAdmin('post', '/rates', token, {
        shippingMethodId: 9,
        districtId: null,
        cityId: 6,
        rate: 10,
      }).expect(400);
      expect(res.body).toMatchObject({
        message: 'The shipping rate is not valid',
        errors: [
          'There is no shipping method with id 9',
          'cityId needs a districtId',
        ],
      });
      await rate(14, 11, 10).expect(400);
      await rate(14, null, 10.555).expect(400);

      res = await shippingAdmin('get', '/rates?districtId=14', token).expect(
        200,
      );
      expect(data(res)).toMatchObject({
        totalCount: 2,
        items: [{ cityId: null }, { cityId: 6 }],
      });

      await addToCart({
        ProductId: 1002,
        Quantity: 3,
        Attributes: [{ AttributeId: 1, ValueIds: [12] }],
      }).expect(200);
      const estimateRate = async (query: string) =>
        (
          (
            await request(http)
              .get(`/api/v1/shoppingcart/estimateshipping${query}`)
              .set('deviceId', DEVICE_ID)
              .expect(200)
          ).body as { Data: { ShippingOptions: { Rate: number }[] } }
        ).Data.ShippingOptions.map((option) => option.Rate);
      expect(await estimateRate('?DistrictId=14&AreaId=6')).toEqual([40]);

      res = await shippingAdmin('put', '/rates/3', token, {
        shippingMethodId: 1,
        districtId: 14,
        cityId: 6,
        rate: 35,
      }).expect(200);
      expect(data(res)).toMatchObject({ shippingRateId: 3, rate: 35 });
      expect(await estimateRate('?DistrictId=14&AreaId=6')).toEqual([35]);

      await shippingAdmin('delete', '/rates/3', token).expect(200);
      expect(await estimateRate('?DistrictId=14&AreaId=6')).toEqual([60]);
      await shippingAdmin('delete', '/rates/3', token).expect(404);
      await shippingAdmin('get', '/rates/3', token).expect(404);
    });
  });

  describe('/api/v1/checkout and /api/v1/order', () => {
    const KEY = 'order-key-0001';
    /** 2 × tk 1,450 */
    const sneakers = {
      ProductId: 1001,
      Quantity: 2,
      Attributes: sizeAndColor(11, 21),
    };
    /** 3 × tk 160 */
    const notebooks = {
      ProductId: 1002,
      Quantity: 3,
      Attributes: [{ AttributeId: 1, ValueIds: [12] }],
    };
    const mirpur = {
      FullName: 'Jane Doe',
      Phone: '+8801700000000',
      DistrictId: 14,
      AreaId: 6,
      StreetAddress: 'House 12, Road 5',
      ZipPostalCode: '1216',
    };
    const form = (change: object = {}) => ({
      ShippingAddressId: 1,
      ShippingMethodId: 1,
      PaymentMethod: 'Payments.CashOnDelivery',
      ...change,
    });
    const checkout = (
      step: 'summary' | 'confirm',
      data: object,
      { token, key }: { token?: string; key?: string } = {},
    ) => {
      const req = request(http)
        .post(`/api/v1/checkout/${step}`)
        .set('deviceId', DEVICE_ID);
      if (token) req.set('Token', token);
      if (key) req.set('Idempotency-Key', key);
      return req.send({ Data: data });
    };
    const orders = (method: 'get' | 'post', path: string, token?: string) => {
      const req = request(http)
        [method](`/api/v1/order${path}`)
        .set('deviceId', DEVICE_ID);
      return token ? req.set('Token', token) : req;
    };
    const cartOf = async (token?: string) => {
      const req = request(http)
        .get('/api/v1/shoppingcart')
        .set('deviceId', DEVICE_ID);
      const res = await (token ? req.set('Token', token) : req).expect(200);
      return (res.body as { Data: { Items: { ProductId: number }[] } }).Data;
    };
    const stockOf = async (productId: number, stockKey: string | null) => {
      const product = (await productRepository.findById(productId))!;
      return stockKey === null
        ? product.stockQuantity
        : product.combinations.find((c) => c.attributesKey === stockKey)!
            .stockQuantity;
    };
    const data = (res: { body: unknown }) =>
      (res.body as { Data: Record<string, unknown> }).Data;

    /** Standard delivery: tk 60 in Dhaka, tk 120 elsewhere. */
    const seedShipping = async () => {
      const { shippingMethodId } = await shippingMethodRepository.create({
        name: 'Standard delivery',
        description: null,
        displayOrder: 0,
        active: true,
      });
      for (const [districtId, rate] of [
        [null, 120],
        [14, 60],
      ] as const) {
        await shippingRateRepository.create({
          shippingMethodId,
          districtId,
          cityId: null,
          rate,
        });
      }
    };
    /** Jane, signed in, with her Mirpur address (id 1), sneakers and notebooks in her cart. */
    const janeWithCart = async () => {
      await seedShipping();
      const token = await registerCustomer();
      await request(http)
        .post('/api/v1/customer/addresses')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .send({ Data: mirpur })
        .expect(200);
      await addToCart(sneakers, { token }).expect(200);
      await addToCart(notebooks, { token }).expect(200);
      return token;
    };

    it('refuses lines of one product that together need more than its stock', async () => {
      const token = await janeWithCart();
      await addToCart(
        {
          ...sneakers,
          Attributes: [
            ...sizeAndColor(11, 21),
            { AttributeId: 3, ValueIds: [31] },
          ],
        },
        { token },
      ).expect(200);
      await productRepository.setStock(1001, '1:11|2:21', 3);

      const res = await checkout('summary', form(), { token }).expect(400);
      expectAppError(res.body, 'Your cart cannot be checked out', [
        'Classic Canvas Sneaker: Only 3 left in stock (2 more in your cart with other options)',
        'Classic Canvas Sneaker: Only 3 left in stock (2 more in your cart with other options)',
      ]);
    });

    it('summarises the order, then places it once however often it is confirmed', async () => {
      await settingsRepository.saveSettings({
        ...DEFAULT_STORE_SETTINGS,
        codAdditionalFee: 20,
      });
      const token = await janeWithCart();

      let res = await checkout(
        'summary',
        form({ CustomerNote: 'Call first' }),
        {
          token,
        },
      ).expect(200);
      expect(res.body).toMatchObject({ Message: '', ErrorList: [''] });
      expect(data(res)).toMatchObject({
        Items: [
          {
            ProductId: 1001,
            Sku: 'SNK-11-21',
            Quantity: 2,
            UnitPrice: 1450,
            SubTotal: 2900,
          },
          { ProductId: 1002, Quantity: 3, UnitPrice: 160, SubTotal: 480 },
        ],
        ShippingAddress: { DistrictName: 'Dhaka', AreaName: 'Mirpur' },
        BillingAddress: { StreetAddress: 'House 12, Road 5' },
        ShippingMethodName: 'Standard delivery',
        PaymentMethodName: 'Cash on delivery',
        CustomerNote: 'Call first',
        SubTotal: 3380,
        Shipping: 60,
        PaymentMethodAdditionalFee: 20,
        Discount: 0,
        OrderTotal: 3460,
        FormattedOrderTotal: 'tk 3,460.00',
      });
      // The summary changes nothing.
      expect((await cartOf(token)).Items).toHaveLength(2);

      res = await checkout('confirm', form({ CustomerNote: 'Call first' }), {
        token,
        key: KEY,
      }).expect(200);
      expect(res.body).toMatchObject({
        Message: 'Your order has been placed',
        ErrorList: [''],
        Data: {
          OrderId: 1,
          CustomOrderNumber: 'RS-000001',
          OrderStatus: 'Pending',
          PaymentStatus: 'Pending',
          ShippingStatus: 'NotYetShipped',
          OrderTotal: 3460,
          CustomerNote: 'Call first',
          Notes: [],
          IsCancellable: true,
        },
      });
      expect(await stockOf(1001, '1:11|2:21')).toBe(3);
      expect(await stockOf(1002, null)).toBe(247);
      expect((await cartOf(token)).Items).toEqual([]);

      // A retry, e.g. after a lost response, gets the same order.
      res = await checkout('confirm', form({ CustomerNote: 'Call first' }), {
        token,
        key: KEY,
      }).expect(200);
      expect(data(res)).toMatchObject({ OrderId: 1 });
      expect(orderRepository.all()).toHaveLength(1);
      expect(await stockOf(1001, '1:11|2:21')).toBe(3);

      // The key cannot place another order.
      res = await checkout('confirm', form(), { token, key: KEY }).expect(422);
      expectAppError(
        res.body,
        'This Idempotency-Key was used for another order',
        [
          'Send a new Idempotency-Key for a new order, and the same body when retrying one',
        ],
      );
      expect(orderRepository.all()).toHaveLength(1);

      res = await orders('get', '/history', token).expect(200);
      expect(data(res)).toMatchObject({
        Orders: [
          { OrderId: 1, ItemCount: 5, FormattedOrderTotal: 'tk 3,460.00' },
        ],
        TotalItems: 1,
        TotalPages: 1,
      });
      res = await orders('get', '/1', token).expect(200);
      expect(data(res)).toMatchObject({
        OrderId: 1,
        Items: [{ ProductId: 1001 }, { ProductId: 1002 }],
        ShippingAddress: { FullName: 'Jane Doe', AreaName: 'Mirpur' },
      });
    });

    it('needs an Idempotency-Key to place an order', async () => {
      const token = await janeWithCart();

      let res = await checkout('confirm', form(), { token }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Idempotency-Key header is required',
      ]);
      res = await checkout('confirm', form(), { token, key: 'abc' }).expect(
        400,
      );
      expectAppError(res.body, 'Validation failed', [
        'Idempotency-Key must be 8 to 100 letters, digits, -, _, : or . (a UUID works)',
      ]);
      expect(orderRepository.all()).toEqual([]);
    });

    it('asks guests to sign in, unless the store allows guest checkout', async () => {
      await seedShipping();
      await addToCart(notebooks).expect(200);

      let res = await checkout('summary', form()).expect(401);
      expectAppError(res.body, 'Please sign in to check out', [
        'Sign in or register to check out',
      ]);

      await settingsRepository.saveSettings({
        ...DEFAULT_STORE_SETTINGS,
        anonymousCheckoutAllowed: true,
      });
      res = await checkout('summary', form()).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.ShippingAddressId needs a signed-in customer; send Data.ShippingAddress',
      ]);
      res = await checkout(
        'confirm',
        form({
          ShippingAddressId: null,
          ShippingAddress: { ...mirpur, DistrictId: 10, AreaId: null },
        }),
        { key: KEY },
      ).expect(200);
      expect(data(res)).toMatchObject({
        OrderTotal: 600,
        ShippingAddress: { DistrictName: 'Chattogram' },
        // A guest has no order pages to cancel from.
        IsCancellable: false,
      });
      expect(orderRepository.all()[0]).toMatchObject({
        customerId: null,
        ownerKey: `guest:${DEVICE_ID}`,
      });
      // Order pages are for signed-in customers.
      await orders('get', '/history').expect(401);
    });

    it('places the order only at the total the customer saw', async () => {
      const token = await janeWithCart();

      let res = await checkout('confirm', form({ ExpectedTotal: 3000 }), {
        token,
        key: KEY,
      }).expect(409);
      expect(res.body).toMatchObject({
        Data: {
          Items: [{ ProductId: 1001 }, { ProductId: 1002 }],
          OrderTotal: 3440,
        },
        Message: 'The order total has changed',
        ErrorList: [
          'The total is now tk 3,440.00; review the order and confirm it again',
        ],
      });
      expect(orderRepository.all()).toHaveLength(0);
      expect((await cartOf(token)).Items).toHaveLength(2);

      res = await checkout('confirm', form({ ExpectedTotal: 3440 }), {
        token,
        key: KEY,
      }).expect(200);
      expect(data(res)).toMatchObject({ OrderId: 1, OrderTotal: 3440 });
    });

    it('refuses an order the cart or the form cannot make', async () => {
      const token = await janeWithCart();

      let res = await checkout(
        'summary',
        form({ ShippingAddressId: 9, ShippingMethodId: 1 }),
        {
          token,
        },
      ).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.ShippingAddressId: there is no address 9 in your address book',
      ]);
      res = await checkout('summary', form({ ShippingMethodId: 9 }), {
        token,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', [
        'Data.ShippingMethodId must be a shipping method that delivers to the address',
      ]);

      await productRepository.setStock(1001, '1:11|2:21', 1);
      res = await checkout('confirm', form(), { token, key: KEY }).expect(400);
      expectAppError(res.body, 'Your cart cannot be checked out', [
        'Classic Canvas Sneaker: Only 1 left in stock',
      ]);

      await request(http)
        .delete('/api/v1/shoppingcart')
        .set('deviceId', DEVICE_ID)
        .set('Token', token)
        .expect(200);
      res = await checkout('summary', form(), { token }).expect(400);
      expectAppError(res.body, 'Your shopping cart is empty', [
        'Add products to your cart before checking out',
      ]);
      expect(orderRepository.all()).toEqual([]);
    });

    it('lets the customer cancel a pending order, which puts the stock back, and reorder it', async () => {
      const token = await janeWithCart();
      await checkout('confirm', form(), { token, key: KEY }).expect(200);

      let res = await orders('post', '/1/cancel', token).expect(200);
      expect(res.body).toMatchObject({
        Message: 'Your order has been cancelled',
        Data: {
          OrderStatus: 'Cancelled',
          PaymentStatus: 'Voided',
          IsCancellable: false,
        },
      });
      expect(await stockOf(1001, '1:11|2:21')).toBe(5);
      expect(await stockOf(1002, null)).toBe(250);

      res = await orders('post', '/1/cancel', token).expect(409);
      expectAppError(res.body, 'The order cannot be cancelled', [
        'The order has been cancelled',
      ]);

      res = await orders('post', '/1/reorder', token).expect(200);
      expect(res.body).toStrictEqual({
        Data: { AddedProducts: 2, Warnings: [], TotalShoppingCartProducts: 5 },
        Message: 'The products have been added to your shopping cart',
        ErrorList: [''],
      });
      expect((await cartOf(token)).Items.map((item) => item.ProductId)).toEqual(
        [1001, 1002],
      );
    });

    it("keeps customers out of each other's orders", async () => {
      const token = await janeWithCart();
      await checkout('confirm', form(), { token, key: KEY }).expect(200);
      const other = await registerCustomer({
        ...janeInfo,
        Email: 'john@example.com',
        Phone: '+8801800000000',
        Password: JANE_PASSWORD,
      });

      const res = await orders('get', '/1', other).expect(404);
      expectAppError(res.body, 'Order not found', [
        'There is no order 1 in your order history',
      ]);
      await orders('post', '/1/cancel', other).expect(404);
      await orders('post', '/1/reorder', other).expect(404);
      expect(
        data(await orders('get', '/history', other).expect(200)),
      ).toMatchObject({ Orders: [], TotalItems: 0 });
    });

    describe('discounts and coupon codes', () => {
      const coupon = (
        method: 'post' | 'delete',
        couponCode: string,
        token?: string,
      ) => {
        const req =
          method === 'post'
            ? request(http).post('/api/v1/shoppingcart/applycoupon')
            : request(http).delete(
                `/api/v1/shoppingcart/coupon/${encodeURIComponent(couponCode)}`,
              );
        req.set('deviceId', DEVICE_ID);
        if (token) req.set('Token', token);
        return method === 'post'
          ? req.send({ Data: { CouponCode: couponCode } })
          : req;
      };
      const cartData = async (token: string) => {
        const res = await request(http)
          .get('/api/v1/shoppingcart')
          .set('deviceId', DEVICE_ID)
          .set('Token', token)
          .expect(200);
        return data(res);
      };
      /** 10% off the Notebooks category (4), for anyone. */
      const tenPercentNotebooks = () =>
        discountRepository.put(discountOf({ categoryIds: [4] }));
      /** WELCOME100: tk 100 off a subtotal of tk 1,000, once per customer. */
      const welcome = () => discountRepository.put(welcomeCoupon());
      /** FREESHIP: free delivery, for one order in all. */
      const freeShipping = () =>
        discountRepository.put(
          discountOf({
            discountId: 3,
            name: 'Free delivery',
            discountType: DiscountType.AssignedToShipping,
            discountPercentage: 100,
            categoryIds: [],
            requiresCouponCode: true,
            couponCode: 'FREESHIP',
            discountLimitation: DiscountLimitation.NTimesOnly,
            limitationTimes: 1,
          }),
        );

      it('limits how often one caller may try coupon codes', async () => {
        for (let i = 0; i < 10; i++) {
          await coupon('post', `GUESS${i}`).expect(400);
        }
        const res = await coupon('post', 'GUESS10').expect(429);
        expect(res.headers['retry-after']).toBe('60');
        expectAppError(res.body, 'Too many requests; try again later');

        // A signed-in customer is counted apart from the guests on the IP.
        const token = await registerCustomer();
        await coupon('post', 'GUESS11', token).expect(400);
      });

      it('applies and removes coupon codes, saying why one cannot be used', async () => {
        welcome();

        let res = await coupon('post', 'NOPE').expect(400);
        expectAppError(res.body, 'The coupon code cannot be used', [
          'NOPE: The coupon code is not valid',
        ]);
        // A code that has not started yet gets the same answer.
        discountRepository.put(
          discountOf({
            discountId: 9,
            name: 'Eid sale',
            requiresCouponCode: true,
            couponCode: 'EID2027',
            startDate: new Date(Date.now() + 86_400_000),
          }),
        );
        res = await coupon('post', 'eid2027').expect(400);
        expectAppError(res.body, 'The coupon code cannot be used', [
          'EID2027: The coupon code is not valid',
        ]);
        // A once-per-customer discount needs an account.
        res = await coupon('post', 'welcome100').expect(400);
        expectAppError(res.body, 'The coupon code cannot be used', [
          'WELCOME100: Sign in to use this discount',
        ]);

        const token = await janeWithCart();
        res = await coupon('post', ' welcome100 ', token).expect(200);
        expect(res.body).toMatchObject({
          Message: 'The coupon code has been applied',
          ErrorList: [''],
          Data: {
            SubTotal: 3380,
            SubTotalDiscount: 100,
            FormattedSubTotalDiscount: 'tk 100.00',
            AppliedCoupons: [
              {
                CouponCode: 'WELCOME100',
                DiscountName: 'Welcome tk 100 off',
                IsValid: true,
                Message: null,
              },
            ],
          },
        });
        // Applying it again changes nothing.
        res = await coupon('post', 'WELCOME100', token).expect(200);
        expect(data(res).AppliedCoupons).toHaveLength(1);

        res = await coupon('delete', 'welcome100', token).expect(200);
        expect(res.body).toMatchObject({
          Message: 'The coupon code has been removed',
          Data: { SubTotalDiscount: 0, AppliedCoupons: [] },
        });
        res = await coupon('delete', 'WELCOME100', token).expect(404);
        expectAppError(res.body, 'Coupon code not applied', [
          'Coupon code WELCOME100 is not applied to your cart',
        ]);
        res = await coupon('delete', 'not a code!', token).expect(400);
        expect(res.body).toMatchObject({ Message: 'Validation failed' });
        res = await coupon('post', 'not a code!', token).expect(400);
        expect(res.body).toMatchObject({ Message: 'Validation failed' });
      });

      it('takes product discounts off product pages, lists and the cart', async () => {
        tenPercentNotebooks();

        let res = await getProduct(1002).expect(200);
        expect(data(res)).toMatchObject({
          Price: 108,
          OldPrice: 120,
          Discount: 10,
          DiscountValue: 12,
        });
        res = await changeAttributes(1002, {
          Attributes: [{ AttributeId: 1, ValueIds: [12] }],
        }).expect(200);
        expect(data(res)).toMatchObject({ Price: 144, OldPrice: 160 });

        res = await request(http)
          .get('/api/v1/catalog/category/4/products')
          .set('deviceId', DEVICE_ID)
          .expect(200);
        expect(res.body).toMatchObject({
          Data: {
            Products: {
              Items: [{ Id: 1002, Price: 108, OldPrice: 120, PriceFrom: true }],
            },
          },
        });

        const token = await janeWithCart();
        expect(await cartData(token)).toMatchObject({
          Items: [
            { ProductId: 1001, UnitPrice: 1450, Discount: 0 },
            {
              ProductId: 1002,
              UnitPrice: 144,
              SubTotal: 432,
              Discount: 48,
              FormattedDiscount: 'tk 48.00',
            },
          ],
          SubTotal: 3332,
        });
      });

      it('places an order with its discounts, counts their use and gives it back when cancelled', async () => {
        tenPercentNotebooks();
        welcome();
        const token = await janeWithCart();
        await coupon('post', 'WELCOME100', token).expect(200);
        const discounts = [
          {
            Name: '10% off notebooks',
            CouponCode: null,
            Amount: 48,
            FormattedAmount: 'tk 48.00',
          },
          {
            Name: 'Welcome tk 100 off',
            CouponCode: 'WELCOME100',
            Amount: 100,
            FormattedAmount: 'tk 100.00',
          },
        ];

        let res = await checkout('summary', form(), { token }).expect(200);
        expect(data(res)).toMatchObject({
          Items: [
            { ProductId: 1001, UnitPrice: 1450, SubTotal: 2900, Discount: 0 },
            { ProductId: 1002, UnitPrice: 144, SubTotal: 432, Discount: 48 },
          ],
          SubTotal: 3332,
          SubTotalDiscount: 100,
          Shipping: 60,
          Discount: 0,
          OrderTotal: 3292,
          Discounts: discounts,
        });

        res = await checkout('confirm', form(), { token, key: KEY }).expect(
          200,
        );
        expect(data(res)).toMatchObject({
          OrderId: 1,
          SubTotalDiscount: 100,
          OrderTotal: 3292,
          Discounts: discounts,
        });
        expect(discountUsageRepository.all()).toEqual(
          [
            [1, 48],
            [2, 100],
          ].map(([discountId, amount]) => ({
            discountId,
            amount,
            orderId: 1,
            customOrderNumber: 'RS-000001',
            customerId: 1,
            createdAt: expect.any(Date) as unknown,
            // Only the limited discount 2 took a use.
            counted: discountId === 2,
          })),
        );
        // Only limited discounts count their uses.
        expect(discountRepository.get(1)?.usageCount).toBe(0);
        expect(discountRepository.get(2)?.usageCount).toBe(1);
        // The order used the coupon code: the cart forgets it.
        expect(await cartData(token)).toMatchObject({ AppliedCoupons: [] });
        res = await orders('get', '/1', token).expect(200);
        expect(data(res)).toMatchObject({
          Items: [{ Discount: 0 }, { UnitPrice: 144, Discount: 48 }],
          Discounts: discounts,
        });

        // Once per customer...
        res = await coupon('post', 'WELCOME100', token).expect(400);
        expectAppError(res.body, 'The coupon code cannot be used', [
          'WELCOME100: You have already used this discount',
        ]);
        // ...until the order that used it is cancelled.
        await orders('post', '/1/cancel', token).expect(200);
        expect(discountUsageRepository.all()).toEqual([]);
        expect(discountRepository.get(2)?.usageCount).toBe(0);
        await coupon('post', 'WELCOME100', token).expect(200);
      });

      it('takes shipping discounts off the estimate and checkout, until used up', async () => {
        freeShipping();
        const token = await janeWithCart();
        await coupon('post', 'freeship', token).expect(200);

        let res = await request(http)
          .get('/api/v1/shoppingcart/estimateshipping?DistrictId=14&AreaId=6')
          .set('deviceId', DEVICE_ID)
          .set('Token', token)
          .expect(200);
        expect(data(res)).toMatchObject({
          ShippingOptions: [{ Rate: 0, FormattedRate: 'tk 0.00' }],
        });
        res = await checkout('summary', form(), { token }).expect(200);
        expect(data(res)).toMatchObject({
          Shipping: 0,
          OrderTotal: 3380,
          Discounts: [{ Name: 'Free delivery', Amount: 60 }],
        });

        // Another order takes its only use before Jane confirms.
        await discountRepository.takeUse(3);
        res = await checkout('summary', form(), { token }).expect(200);
        expect(data(res)).toMatchObject({ Shipping: 60, Discounts: [] });
        expect(await cartData(token)).toMatchObject({
          AppliedCoupons: [
            {
              CouponCode: 'FREESHIP',
              IsValid: false,
              Message: 'The discount has been used up',
            },
          ],
        });
        res = await checkout('confirm', form(), { token, key: KEY }).expect(
          200,
        );
        expect(data(res)).toMatchObject({ Shipping: 60, Discounts: [] });
        expect(discountRepository.get(3)?.usageCount).toBe(1);
      });

      describe('/api/v1/admin/discounts', () => {
        const discountAdmin = (
          method: 'get' | 'post' | 'put' | 'delete',
          path: string,
          token?: string,
          body?: object,
        ) => {
          const req = request(http)
            [method](`/api/v1/admin/discounts${path}`)
            .set('deviceId', DEVICE_ID);
          if (token) req.set('Token', token);
          return body === undefined ? req : req.send(body);
        };
        const adminData = (res: { body: unknown }) =>
          (res.body as { data: Record<string, unknown> }).data;
        const anyDate = expect.any(String) as unknown;
        const welcomeForm = {
          name: 'Welcome tk 100 off',
          discountType: 'AssignedToOrderSubTotal',
          discountAmount: 100,
          requiresCouponCode: true,
          couponCode: 'welcome100',
          minimumSubTotal: 1000,
          discountLimitation: 'NTimesPerCustomer',
        };
        const adminToken = async (token?: string) => {
          const signedIn = token ?? (await registerCustomer());
          customerRepository.setRoles(1, ['Registered', 'Administrators']);
          return signedIn;
        };

        it('is only for customers with the ManageDiscounts permission', async () => {
          await discountAdmin('get', '').expect(401);
          const token = await registerCustomer();
          await discountAdmin('get', '', token).expect(403);
          await discountAdmin('post', '', token, welcomeForm).expect(403);
        });

        it('creates, lists, replaces and deletes discounts', async () => {
          const token = await adminToken();

          let res = await discountAdmin('post', '', token, welcomeForm).expect(
            201,
          );
          expect(res.body).toStrictEqual({
            success: true,
            message: 'Discount created',
            timestamp: anyDate,
            data: {
              discountId: 1,
              name: 'Welcome tk 100 off',
              discountType: 'AssignedToOrderSubTotal',
              usePercentage: false,
              discountPercentage: 0,
              discountAmount: 100,
              maximumDiscountAmount: null,
              startDate: null,
              endDate: null,
              requiresCouponCode: true,
              couponCode: 'WELCOME100',
              discountLimitation: 'NTimesPerCustomer',
              limitationTimes: 1,
              timesUsed: 0,
              isCumulative: false,
              productIds: [],
              categoryIds: [],
              manufacturerIds: [],
              minimumSubTotal: 1000,
              customerRoles: [],
              active: true,
              createdAt: anyDate,
              updatedAt: anyDate,
            },
          });

          res = await discountAdmin('post', '', token, {
            ...welcomeForm,
            name: 'Copy',
          }).expect(409);
          expect(res.body).toMatchObject({
            success: false,
            message: 'The coupon code is taken',
            errors: ['Another discount has the coupon code WELCOME100'],
          });
          res = await discountAdmin('post', '', token, {
            name: 'Broken',
            discountType: 'AssignedToSkus',
            productIds: [404],
            minimumSubTotal: 10,
          }).expect(400);
          expect(res.body).toMatchObject({
            message: 'The discount is not valid',
            errors: [
              'discountAmount must be more than 0 without usePercentage',
              'minimumSubTotal does not apply to product discounts',
              'Product 404 does not exist',
            ],
          });
          res = await discountAdmin('post', '', token, {
            name: 'Too much',
            discountType: 'Everything',
            discountPercentage: 120,
          }).expect(400);
          expect(res.body).toMatchObject({ message: 'Validation failed' });

          await discountAdmin('post', '', token, {
            name: '10% off notebooks',
            discountType: 'AssignedToCategories',
            usePercentage: true,
            discountPercentage: 10,
            categoryIds: [4],
          }).expect(201);

          res = await discountAdmin('get', '', token).expect(200);
          expect(res.body).toMatchObject({
            message: 'Discounts',
            data: {
              items: [{ discountId: 2 }, { discountId: 1 }],
              pageNumber: 1,
              pageSize: 20,
              totalCount: 2,
              totalPages: 1,
            },
          });
          res = await discountAdmin('get', '?q=welcome', token).expect(200);
          expect(adminData(res)).toMatchObject({
            items: [{ discountId: 1 }],
            totalCount: 1,
          });
          res = await discountAdmin(
            'get',
            '?discountType=AssignedToCategories&active=true',
            token,
          ).expect(200);
          expect(adminData(res)).toMatchObject({
            items: [{ discountId: 2, categoryIds: [4] }],
          });

          res = await discountAdmin('put', '/1', token, {
            ...welcomeForm,
            active: false,
          }).expect(200);
          expect(res.body).toMatchObject({
            message: 'Discount saved',
            data: { discountId: 1, active: false, couponCode: 'WELCOME100' },
          });
          await discountAdmin('put', '/9', token, welcomeForm).expect(404);

          res = await discountAdmin('delete', '/2', token).expect(200);
          expect(res.body).toMatchObject({
            success: true,
            message: 'Discount deleted',
          });
          await discountAdmin('get', '/2', token).expect(404);
          await discountAdmin('delete', '/2', token).expect(404);
        });

        it('reads a date alone as the whole day in Dhaka', async () => {
          const token = await adminToken();
          let res = await discountAdmin('post', '', token, {
            name: 'December tk 10 off',
            discountType: 'AssignedToOrderTotal',
            discountAmount: 10,
            startDate: '2026-12-01',
            endDate: '2026-12-31',
          }).expect(201);
          expect(adminData(res)).toMatchObject({
            startDate: '2026-11-30T18:00:00.000Z',
            endDate: '2026-12-31T17:59:59.999Z',
          });
          // One day is a valid range: it starts and ends on that day.
          res = await discountAdmin('post', '', token, {
            name: 'Victory Day tk 10 off',
            discountType: 'AssignedToOrderTotal',
            discountAmount: 10,
            startDate: '2026-12-16',
            endDate: '2026-12-16',
          }).expect(201);
          expect(adminData(res)).toMatchObject({
            startDate: '2026-12-15T18:00:00.000Z',
            endDate: '2026-12-16T17:59:59.999Z',
          });
        });

        it('takes a deleted category off its discounts, which still save', async () => {
          const token = await adminToken();
          const form = {
            name: 'Stationery tk 10 off',
            discountType: 'AssignedToCategories',
            discountAmount: 10,
            categoryIds: [5, 4],
          };
          let res = await discountAdmin('post', '', token, form).expect(201);
          const discountId = adminData(res).discountId as number;

          await request(http)
            .delete('/api/v1/admin/categories/4')
            .set('deviceId', DEVICE_ID)
            .set('Token', token)
            .expect(200);
          res = await discountAdmin('get', `/${discountId}`, token).expect(200);
          expect(adminData(res).categoryIds).toEqual([5]);
          // Adding it again is refused.
          res = await discountAdmin(
            'put',
            `/${discountId}`,
            token,
            form,
          ).expect(400);
          expect(res.body).toMatchObject({
            errors: ['Category 4 does not exist'],
          });

          // A discount saved before deletes did this still lists it: saving
          // it leaves the category out instead of refusing.
          discountRepository.put({
            ...discountRepository.get(discountId)!,
            categoryIds: [5, 4],
          });
          res = await discountAdmin('put', `/${discountId}`, token, {
            ...form,
            discountAmount: 20,
          }).expect(200);
          expect(adminData(res)).toMatchObject({
            categoryIds: [5],
            discountAmount: 20,
          });
        });

        it('lists the orders that used a discount', async () => {
          const token = await adminToken(await janeWithCart());
          await discountAdmin('post', '', token, welcomeForm).expect(201);
          await coupon('post', 'WELCOME100', token).expect(200);
          await checkout('confirm', form(), { token, key: KEY }).expect(200);

          let res = await discountAdmin('get', '/1/usage', token).expect(200);
          expect(res.body).toStrictEqual({
            success: true,
            message: 'Discount usage',
            timestamp: anyDate,
            data: {
              items: [
                {
                  orderId: 1,
                  customOrderNumber: 'RS-000001',
                  customerId: 1,
                  amount: 100,
                  createdAt: anyDate,
                },
              ],
              pageNumber: 1,
              pageSize: 20,
              totalCount: 1,
              totalPages: 1,
            },
          });
          res = await discountAdmin('get', '/1', token).expect(200);
          expect(adminData(res)).toMatchObject({ timesUsed: 1 });

          res = await request(http)
            .get('/api/v1/admin/orders/1')
            .set('deviceId', DEVICE_ID)
            .set('Token', token)
            .expect(200);
          expect(adminData(res)).toMatchObject({
            orderSubtotal: 3380,
            orderSubTotalDiscount: 100,
            orderTotal: 3340,
            discounts: [
              {
                discountId: 1,
                name: 'Welcome tk 100 off',
                discountType: 'AssignedToOrderSubTotal',
                couponCode: 'WELCOME100',
                amount: 100,
              },
            ],
          });
          await discountAdmin('get', '/9/usage', token).expect(404);
        });

        it('documents the coupon and admin discount routes', async () => {
          const res = await request(http).get('/api/docs-json').expect(200);
          const document = res.body as OpenAPIObject;

          expect(document.tags).toContainEqual(
            expect.objectContaining({ name: 'Admin - Discounts' }),
          );
          expect(
            document.paths['/api/v1/shoppingcart/applycoupon'].post,
          ).toMatchObject({ tags: ['Shopping cart'] });
          expect(
            document.paths['/api/v1/shoppingcart/coupon/{couponCode}'].delete,
          ).toMatchObject({ tags: ['Shopping cart'] });
          for (const [path, methods] of [
            ['/api/v1/admin/discounts', ['get', 'post']],
            ['/api/v1/admin/discounts/{discountId}', ['get', 'put', 'delete']],
            ['/api/v1/admin/discounts/{discountId}/usage', ['get']],
          ] as const) {
            for (const method of methods) {
              expect(document.paths[path][method]).toMatchObject({
                tags: ['Admin - Discounts'],
                security: [{ deviceId: [], token: [] }],
              });
            }
          }
          expect(document.components?.schemas).toHaveProperty(
            'DiscountFormDto',
          );
        });
      });
    });

    describe('/api/v1/admin/orders', () => {
      const admin = (
        method: 'get' | 'post',
        path: string,
        token?: string,
        body?: object,
      ) => {
        const req = request(http)
          [method](`/api/v1/admin/orders${path}`)
          .set('deviceId', DEVICE_ID);
        if (token) req.set('Token', token);
        return body === undefined ? req : req.send(body);
      };
      const adminData = (res: { body: unknown }) =>
        (res.body as { data: Record<string, unknown> }).data;
      /** Jane, an administrator too, with order 1 placed. */
      const placed = async () => {
        const token = await janeWithCart();
        customerRepository.setRoles(1, ['Registered', 'Administrators']);
        await checkout('confirm', form(), { token, key: KEY }).expect(200);
        return token;
      };

      /** Takes a placed order up to where it can be shipped. */
      const prepare = async (token: string) => {
        await admin('post', '/1/confirm', token).expect(200);
        await admin('post', '/1/process', token).expect(200);
      };

      it('is only for customers with the ManageOrders permission', async () => {
        await admin('get', '').expect(401);
        const token = await registerCustomer();
        await admin('get', '', token).expect(403);
        await admin('post', '/1/ship', token).expect(403);
      });

      it('moves an order from placed to complete, collecting cash on delivery', async () => {
        const token = await placed();

        let res = await admin('post', '/1/ship', token).expect(409);
        expect(res.body).toMatchObject({
          errors: ['Start processing the order before shipping it'],
        });
        res = await admin('post', '/1/confirm', token).expect(200);
        expect(res.body).toMatchObject({
          message: 'Order confirmed',
          data: {
            orderStatus: 'Confirmed',
            confirmedAt: expect.any(String) as unknown,
          },
        });
        res = await admin('post', '/1/process', token).expect(200);
        expect(res.body).toMatchObject({
          success: true,
          message: 'Order is being processed',
          data: { orderStatus: 'Processing' },
        });
        // The customer can no longer cancel it.
        res = await orders('post', '/1/cancel', token).expect(409);
        expectAppError(res.body, 'The order cannot be cancelled', [
          'The store has already confirmed the order; contact the store to cancel it',
        ]);

        res = await admin('post', '/1/ship', token).expect(200);
        expect(adminData(res)).toMatchObject({
          shippingStatus: 'Shipped',
          shippedAt: expect.any(String) as unknown,
        });
        res = await admin('post', '/1/cancel', token).expect(409);
        expect(res.body).toMatchObject({
          message: 'The order cannot be cancelled',
          errors: ['A shipped order cannot be cancelled'],
        });

        res = await admin('post', '/1/deliver', token).expect(200);
        expect(adminData(res)).toMatchObject({
          orderStatus: 'Complete',
          paymentStatus: 'Paid',
          shippingStatus: 'Delivered',
          paidAt: expect.any(String) as unknown,
          deliveredAt: expect.any(String) as unknown,
        });
        res = await admin('post', '/1/markpaid', token).expect(409);
        expect(res.body).toMatchObject({ errors: ['The order is complete'] });

        res = await admin('post', '/1/notes', token, {
          note: ' Thanks for your order! ',
          displayToCustomer: true,
        }).expect(201);
        expect(
          (adminData(res).notes as { note: string }[]).map((n) => n.note),
        ).toEqual([
          'The order was placed',
          'The order has been confirmed',
          'The order is being processed',
          'The order has been shipped',
          'The order has been delivered and paid for in cash',
          'Thanks for your order!',
        ]);
        res = await orders('get', '/1', token).expect(200);
        expect(data(res)).toMatchObject({
          Status: 'Delivered',
          PaymentMethodName: 'Cash on delivery',
          StatusHistory: [
            'Order Placed',
            'Confirmed',
            'Processing',
            'Delivering',
            'Delivered',
          ].map((StatusName) => ({
            StatusName,
            Date: expect.any(String) as unknown,
            IsCompleted: true,
          })),
        });
        expect(data(res).Notes).toEqual([
          {
            Note: 'Thanks for your order!',
            CreatedOn: expect.any(String) as unknown,
          },
        ]);
      });

      it('records a refused parcel as returned: cancelled, restocked, emailed', async () => {
        const token = await placed();

        let res = await admin('post', '/1/return', token).expect(409);
        expect(res.body).toMatchObject({
          message: 'The order cannot be returned',
          errors: ['The order has not been shipped; cancel it instead'],
        });

        await prepare(token);
        await admin('post', '/1/ship', token).expect(200);
        await backgroundWork.runAll();
        res = await admin('post', '/1/return', token).expect(200);
        expect(res.body).toMatchObject({
          message: 'Order returned',
          data: {
            orderStatus: 'Cancelled',
            paymentStatus: 'Voided',
            shippingStatus: 'Shipped',
            cancelledAt: expect.any(String) as unknown,
            returnedAt: expect.any(String) as unknown,
          },
        });
        expect((adminData(res).notes as { note: string }[]).at(-1)?.note).toBe(
          'Delivery refused; the order came back to the store',
        );
        expect(await stockOf(1001, '1:11|2:21')).toBe(5);
        expect(await stockOf(1002, null)).toBe(250);

        await backgroundWork.runAll();
        expect(emailSender.sent.at(-1)).toMatchObject({
          to: 'jane@example.com',
          subject: 'Order RS-000001 came back to us',
        });

        res = await admin('post', '/1/return', token).expect(409);
        expect(res.body).toMatchObject({
          errors: ['The order has been cancelled'],
        });
        res = await orders('get', '/1', token).expect(200);
        expect(data(res)).toMatchObject({
          OrderStatus: 'Cancelled',
          IsCancellable: false,
        });
      });

      it('keeps an activity log of the changes admins make, not of reads or failures', async () => {
        const activityLog = (query: string, token?: string) => {
          const req = request(http)
            .get(`/api/v1/admin/activity-log${query}`)
            .set('deviceId', DEVICE_ID);
          return token ? req.set('Token', token) : req;
        };
        await activityLog('').expect(401);
        const token = await placed();

        await prepare(token);
        await admin('post', '/1/ship', token).expect(200);
        await admin('post', '/1/cancel', token).expect(409);
        await admin('get', '/1', token).expect(200);

        let res = await activityLog('', token).expect(200);
        expect(res.body).toMatchObject({
          success: true,
          message: 'Activity log',
          data: {
            pageNumber: 1,
            totalCount: 3,
            items: [
              {
                activityLogId: 3,
                customerId: 1,
                permission: 'ManageOrders',
                summary: 'Mark an order shipped',
                method: 'POST',
                route: '/api/v1/admin/orders/:orderId/ship',
                params: { orderId: '1' },
                ipAddress: expect.any(String) as unknown,
                createdAt: expect.any(String) as unknown,
              },
              {
                activityLogId: 2,
                route: '/api/v1/admin/orders/:orderId/process',
              },
              {
                activityLogId: 1,
                route: '/api/v1/admin/orders/:orderId/confirm',
              },
            ],
          },
        });

        res = await activityLog('?q=SHIP&customerId=1', token).expect(200);
        expect(res.body).toMatchObject({
          data: { totalCount: 1, items: [{ activityLogId: 3 }] },
        });
        res = await activityLog('?permission=ManageCatalog', token).expect(200);
        expect(res.body).toMatchObject({ data: { totalCount: 0, items: [] } });
        await activityLog('?permission=Everything', token).expect(400);

        // Only for customers with the ManageActivityLog permission.
        customerRepository.setRoles(1, ['Registered']);
        await activityLog('', token).expect(403);
      });

      it('cancels an order before it ships, putting the stock back', async () => {
        const token = await placed();
        await prepare(token);

        const res = await admin('post', '/1/cancel', token).expect(200);
        expect(adminData(res)).toMatchObject({
          orderStatus: 'Cancelled',
          paymentStatus: 'Voided',
          cancelledAt: expect.any(String) as unknown,
        });
        expect(await stockOf(1001, '1:11|2:21')).toBe(5);
        await admin('post', '/9/cancel', token).expect(404);
        await admin('post', '/1/notes', token, { note: ' ' }).expect(400);
      });

      it('lists orders newest first, with filters', async () => {
        const token = await placed();
        await addToCart(notebooks, { token }).expect(200);
        await checkout('confirm', form(), {
          token,
          key: 'order-key-0002',
        }).expect(200);
        await prepare(token);
        await admin('post', '/1/ship', token).expect(200);

        let res = await admin('get', '', token).expect(200);
        expect(res.body).toMatchObject({ message: 'Orders' });
        expect(adminData(res)).toMatchObject({
          totalCount: 2,
          items: [
            {
              orderId: 2,
              customerName: 'Jane Doe',
              itemCount: 3,
              orderTotal: 540,
            },
            { orderId: 1, shippingStatus: 'Shipped' },
          ],
        });
        res = await admin('get', '?shippingStatus=NotYetShipped', token).expect(
          200,
        );
        expect(adminData(res)).toMatchObject({
          totalCount: 1,
          items: [{ orderId: 2 }],
        });
        res = await admin('get', '?q=rs-000001&customerId=1', token).expect(
          200,
        );
        expect(adminData(res)).toMatchObject({
          totalCount: 1,
          items: [{ orderId: 1 }],
        });
        await admin('get', '?orderStatus=Shipped', token).expect(400);

        // A date alone is the whole day in Dhaka (UTC+6), to its last moment.
        const dhakaDay = (offsetDays: number) =>
          new Date(Date.now() + 6 * 3_600_000 + offsetDays * 86_400_000)
            .toISOString()
            .slice(0, 10);
        res = await admin(
          'get',
          `?createdFrom=${dhakaDay(0)}&createdTo=${dhakaDay(0)}`,
          token,
        ).expect(200);
        expect(adminData(res)).toMatchObject({ totalCount: 2 });
        res = await admin('get', `?createdTo=${dhakaDay(-1)}`, token).expect(
          200,
        );
        expect(adminData(res)).toMatchObject({ totalCount: 0 });
        await admin('get', '?createdTo=2026-02-30', token).expect(400);

        res = await admin('get', '/1', token).expect(200);
        expect(res.body).toMatchObject({
          message: 'Order',
          data: {
            orderId: 1,
            customerId: 1,
            paymentMethodSystemName: 'Payments.CashOnDelivery',
            items: [{ productId: 1001 }, { productId: 1002 }],
          },
        });
        // How stock is keyed stays inside the API.
        expect(adminData(res).items).not.toContainEqual(
          expect.objectContaining({ stockKey: expect.anything() as unknown }),
        );
        await admin('get', '/9', token).expect(404);
      });

      describe('editing', () => {
        const put = (path: string, token: string | undefined, body: object) => {
          const req = request(http)
            .put(`/api/v1/admin/orders${path}`)
            .set('deviceId', DEVICE_ID);
          if (token) req.set('Token', token);
          return req.send(body);
        };
        const versionOf = async (token: string): Promise<string> =>
          adminData(await admin('get', '/1', token).expect(200))
            .updatedAt as string;
        const sneakerLine = (quantity: number) => ({
          productId: 1001,
          attributes: [
            { attributeId: 2, valueIds: [21] },
            { attributeId: 1, valueIds: [11] },
          ],
          quantity,
        });

        it('is only for customers with the ManageOrders permission', async () => {
          const body = { updatedAt: new Date().toISOString(), items: [] };
          await put('/1/items', undefined, body).expect(401);
          const token = await registerCustomer();
          await put('/1/items', token, body).expect(403);
          await put('/1/addresses', token, body).expect(403);
        });

        it('edits the items, moving the stock, once per version', async () => {
          const token = await placed();
          const updatedAt = await versionOf(token);

          let res = await put('/1/items', token, {
            updatedAt,
            items: [sneakerLine(3), { productId: 1003, quantity: 2 }],
            note: 'Changed by phone',
          }).expect(200);
          expect(res.body).toMatchObject({
            message: 'Order items saved',
            data: {
              items: [
                {
                  productId: 1001,
                  quantity: 3,
                  unitPrice: 1450,
                  subTotal: 4350,
                },
                { productId: 1003, quantity: 2, unitPrice: 15, subTotal: 30 },
              ],
              orderSubtotal: 4380,
              orderShipping: 60,
              orderTotal: 4440,
              editable: true,
            },
          });
          const edited = adminData(res);
          expect(edited.updatedAt).not.toBe(updatedAt);
          expect(
            (edited.notes as { note: string }[]).map((n) => n.note).slice(-2),
          ).toEqual([
            'The order was edited: Classic Canvas Sneaker (Size: M; Color: Red): quantity 2 → 3; Dust-Free Eraser: added 2 at tk 15.00; A5 Spiral Notebook (Pages: 200 pages): removed 3. Total tk 3,440.00 → tk 4,440.00',
            'Changed by phone',
          ]);
          expect(await stockOf(1001, '1:11|2:21')).toBe(2);
          expect(await stockOf(1002, null)).toBe(250);
          expect(await stockOf(1003, null)).toBe(498);
          // The customer sees the edited order.
          res = await orders('get', '/1', token).expect(200);
          expect(data(res)).toMatchObject({ OrderTotal: 4440 });

          // The version was used up.
          res = await put('/1/items', token, {
            updatedAt,
            items: [sneakerLine(1)],
          }).expect(409);
          expect(res.body).toMatchObject({ message: 'The order has changed' });
          expect(await stockOf(1001, '1:11|2:21')).toBe(2);
        });

        it('refuses more than the stock, a repeated line and no lines', async () => {
          const token = await placed();
          const updatedAt = await versionOf(token);

          let res = await put('/1/items', token, {
            updatedAt,
            items: [sneakerLine(9)],
          }).expect(409);
          expect(res.body).toMatchObject({
            message: 'Not enough stock',
            errors: [
              'Classic Canvas Sneaker (Size: M; Color: Red): not 7 more in stock',
            ],
          });
          expect(await stockOf(1002, null)).toBe(247);

          res = await put('/1/items', token, {
            updatedAt,
            items: [sneakerLine(1), sneakerLine(2)],
          }).expect(400);
          expect(res.body).toMatchObject({
            errors: [
              'items[1] has the product and attributes of items[0]; give their total quantity in one line',
            ],
          });
          await put('/1/items', token, { updatedAt, items: [] }).expect(400);
          await put('/1/items', token, { items: [sneakerLine(1)] }).expect(400);
          await put('/1/items', token, {
            updatedAt,
            items: [{ productId: 1001, quantity: 1 }],
          }).expect(400);
          expect(await versionOf(token)).toBe(updatedAt);
        });

        it('refuses to edit a shipped order', async () => {
          const token = await placed();
          await prepare(token);
          await admin('post', '/1/ship', token).expect(200);
          const updatedAt = await versionOf(token);

          const res = await put('/1/items', token, {
            updatedAt,
            items: [sneakerLine(1)],
          }).expect(409);
          expect(res.body).toMatchObject({
            message: 'The order cannot be edited',
            errors: ['A shipped order cannot be edited'],
          });
          expect(adminData(await admin('get', '/1', token))).toMatchObject({
            editable: false,
          });
        });

        it('moves the delivery and prices shipping there', async () => {
          const token = await placed();
          const updatedAt = await versionOf(token);
          const chattogram = {
            fullName: 'Jane Doe',
            phone: '+8801700000000',
            districtId: 10,
            streetAddress: 'House 1, Agrabad',
          };

          let res = await put('/1/addresses', token, {
            updatedAt,
            shippingAddress: {
              ...chattogram,
              phone: 'call me',
              districtId: 99,
            },
          }).expect(400);
          expect(res.body).toMatchObject({
            errors: expect.arrayContaining([
              'shippingAddress.phone must be 7 to 15 digits, optionally starting with +',
            ]) as unknown,
          });
          await put('/1/addresses', token, { updatedAt }).expect(400);

          res = await put('/1/addresses', token, {
            updatedAt,
            shippingAddress: chattogram,
            recalculateShipping: true,
          }).expect(200);
          expect(adminData(res)).toMatchObject({
            shippingAddress: { districtId: 10, districtName: 'Chattogram' },
            billingAddress: { districtId: 14 },
            orderShipping: 120,
            orderTotal: 3500,
          });
        });
      });

      describe('exporting', () => {
        const exportOrders = (query: string, token?: string) =>
          admin('get', `/export${query}`, token);

        it('exports the orders that pass the filters as CSV, and logs it', async () => {
          await exportOrders('').expect(401);
          const token = await placed();
          // A delivery address a spreadsheet would run as a formula.
          await request(http)
            .put('/api/v1/admin/orders/1/addresses')
            .set('deviceId', DEVICE_ID)
            .set('Token', token)
            .send({
              updatedAt: adminData(await admin('get', '/1', token).expect(200))
                .updatedAt,
              shippingAddress: {
                fullName: 'Jane Doe',
                phone: '+8801700000000',
                districtId: 10,
                streetAddress: '=HYPERLINK("http://evil.test")',
              },
            })
            .expect(200);

          const res = await exportOrders('?orderStatus=Pending', token).expect(
            200,
          );

          expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
          expect(res.headers['content-disposition']).toMatch(
            /^attachment; filename="orders-\d{4}-\d{2}-\d{2}\.csv"$/,
          );
          const [header, row, ...rest] = res.text.split('\r\n');
          expect(header).toBe(
            '\uFEFForderId,customOrderNumber,createdAt,customerId,customerEmail,orderStatus,paymentStatus,shippingStatus,paymentMethod,shippingMethod,itemCount,items,orderSubtotal,orderSubTotalDiscount,orderShipping,paymentMethodAdditionalFee,orderDiscount,orderTotal,shippingName,shippingPhone,shippingDistrict,shippingCity,shippingStreetAddress,paidAt,shippedAt,deliveredAt,cancelledAt',
          );
          expect(row).toMatch(
            /^1,[^,]+,[^,]+,1,jane@example\.com,Pending,Pending,NotYetShipped,/,
          );
          expect(row).toContain(
            ',5,2 × Classic Canvas Sneaker (Size: M; Color: Red) | 3 × A5 Spiral Notebook (Pages: 200 pages),',
          );
          expect(row).toContain(
            ',3380,0,60,0,0,3440,Jane Doe,+8801700000000,Chattogram,,',
          );
          expect(row).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
          expect(rest).toEqual(['']);

          // Who exported what is in the activity log.
          expect(activityLogRepository.entries).toContainEqual(
            expect.objectContaining({
              customerId: 1,
              permission: 'ManageOrders',
              summary: 'Export orders',
              method: 'GET',
              route: '/api/v1/admin/orders/export',
              query: { orderStatus: 'Pending' },
            }),
          );

          const none = await exportOrders(
            '?orderStatus=Complete',
            token,
          ).expect(200);
          expect(none.text.split('\r\n')).toHaveLength(2);
          // The filters are checked; paging is not taken.
          await exportOrders('?orderStatus=Lost', token).expect(400);
          const paged = await exportOrders('?pageSize=5', token).expect(400);
          expect(paged.body).toMatchObject({ success: false, statusCode: 400 });

          customerRepository.setRoles(1, ['Registered']);
          await exportOrders('', token).expect(403);
        });

        it('refuses more orders than an export holds', async () => {
          const token = await placed();
          const [order] = orderRepository.all();
          const read = vi
            .spyOn(orderRepository, 'findAdminExport')
            .mockResolvedValue(Array.from({ length: 10_001 }, () => order));

          const res = await exportOrders('', token).expect(413);

          expect(read).toHaveBeenCalledWith(expect.any(Object), 10_001);
          expect(res.body).toMatchObject({
            success: false,
            statusCode: 413,
            message: 'The export is too large',
            errors: [
              'The export has more than 10,000 rows; narrow the filters',
            ],
          });
          expect(
            activityLogRepository.entries.filter(
              (entry) => entry.method === 'GET',
            ),
          ).toEqual([]);
        });
      });
    });

    describe('order emails', () => {
      const CRON = 'Bearer e2e-cron-secret-of-32-characters';
      const job = (authorization?: string, method: 'get' | 'post' = 'get') => {
        const req = request(http)[method]('/api/v1/internal/jobs/send-emails');
        return authorization ? req.set('Authorization', authorization) : req;
      };
      const emails = (method: 'get' | 'post', path: string, token?: string) => {
        const req = request(http)
          [method](`/api/v1/admin/emails${path}`)
          .set('deviceId', DEVICE_ID);
        return token ? req.set('Token', token) : req;
      };

      it('words an email by its active template, and by the coded email when it is off', async () => {
        const token = await janeWithCart();
        await messageTemplateRepository.save(
          'OrderPlaced.CustomerNotification' as never,
          {
            subject: 'We got order %Order.OrderNumber%',
            body: '<p>Thanks %Order.CustomerFirstName%, %Order.OrderTotal% to pay.</p>%Order.Products%',
            isActive: true,
          },
        );
        await messageTemplateRepository.save(
          'OrderPlaced.StoreOwnerNotification' as never,
          { subject: 'Off', body: '<p>Off</p>', isActive: false },
        );

        await checkout('confirm', form(), { token, key: KEY }).expect(200);

        expect(
          queuedEmailRepository.emails.map(({ to, subject }) => ({
            to,
            subject,
          })),
        ).toStrictEqual([
          { to: 'jane@example.com', subject: 'We got order RS-000001' },
          { to: 'owner@rsstationers.test', subject: 'New order RS-000001' },
        ]);
        expect(queuedEmailRepository.emails[0].text).toContain(
          'Thanks Jane Doe, tk 3,440.00 to pay.',
        );
        expect(queuedEmailRepository.emails[0].html).toContain('tk 3,440.00');
        expect(queuedEmailRepository.emails[0]).not.toHaveProperty('tokens');
      });

      it('queues the confirmation and the store notification with the order, and the job sends them', async () => {
        const token = await janeWithCart();
        await checkout('confirm', form({ CustomerNote: 'Call first' }), {
          token,
          key: KEY,
        }).expect(200);
        // A repeated confirmation queues and sends nothing more.
        await checkout('confirm', form({ CustomerNote: 'Call first' }), {
          token,
          key: KEY,
        }).expect(200);
        expect(backgroundWork.names).toEqual(['Sending queued emails']);

        expect(
          queuedEmailRepository.emails.map(({ to, subject, orderId }) => ({
            to,
            subject,
            orderId,
          })),
        ).toStrictEqual([
          {
            to: 'jane@example.com',
            subject: 'Order RS-000001 received',
            orderId: 1,
          },
          {
            to: 'owner@rsstationers.test',
            subject: 'New order RS-000001',
            orderId: 1,
          },
        ]);
        expect(emailSender.sent).toHaveLength(0);

        // Only the scheduler, with the secret, may run the job.
        let res = await job().expect(401);
        expect(res.body).toMatchObject({
          success: false,
          message: 'Not allowed',
          errors: ['Send Authorization: Bearer <CRON_SECRET>'],
        });
        await job('Bearer not-the-cron-secret').expect(401);
        await job(CRON.replace('Bearer ', '')).expect(401);
        await job(undefined, 'post').expect(401);

        res = await job(CRON).expect(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body).toMatchObject({
          success: true,
          message: 'Emails sent',
          data: { sent: 2, failed: 0, more: false },
        });
        expect(emailSender.sent).toStrictEqual([
          expect.objectContaining({
            to: 'jane@example.com',
            toName: 'Jane Doe',
            subject: 'Order RS-000001 received',
            html: expect.stringContaining('tk 3,440.00') as unknown,
            text: expect.stringContaining('Total: tk 3,440.00') as unknown,
          }),
          expect.objectContaining({
            to: 'owner@rsstationers.test',
            subject: 'New order RS-000001',
            text: expect.stringContaining(
              "Customer's note: Call first",
            ) as unknown,
          }),
        ]);
        // Nothing is sent twice.
        res = await job(CRON, 'post').expect(200);
        expect(res.body).toMatchObject({
          data: { sent: 0, failed: 0, more: false },
        });
      });

      it('sends them right after the response, leaving the job nothing', async () => {
        const token = await janeWithCart();
        await checkout('confirm', form(), { token, key: KEY }).expect(200);
        expect(emailSender.sent).toHaveLength(0);

        await backgroundWork.runAll();
        expect(emailSender.sent.map(({ to }) => to)).toStrictEqual([
          'jane@example.com',
          'owner@rsstationers.test',
        ]);
        const res = await job(CRON).expect(200);
        expect(res.body).toMatchObject({
          data: { sent: 0, failed: 0, more: false },
        });
      });

      it('lets an admin see the outbox and send an email again', async () => {
        await emails('get', '').expect(401);
        const token = await janeWithCart();
        await emails('get', '', token).expect(403);
        customerRepository.setRoles(1, ['Registered', 'Administrators']);
        await checkout('confirm', form(), { token, key: KEY }).expect(200);

        // The SMTP server refuses the first email.
        emailSender.failNext = 1;
        let res = await job(CRON).expect(200);
        expect(res.body).toMatchObject({
          data: { sent: 1, failed: 1, more: false },
        });

        res = await emails('get', '?status=Queued', token).expect(200);
        expect(res.body).toMatchObject({
          success: true,
          message: 'Emails',
          data: {
            totalCount: 1,
            items: [
              {
                queuedEmailId: 1,
                template: 'OrderPlaced.CustomerNotification',
                status: 'Queued',
                to: 'jane@example.com',
                sentTries: 1,
                sentAt: null,
                lastError: 'connect ECONNREFUSED 127.0.0.1:587',
              },
            ],
          },
        });
        const [listed] = (
          res.body as { data: { items: Record<string, unknown>[] } }
        ).data.items;
        expect(listed).not.toHaveProperty('html');

        res = await emails('get', '?status=Sent&q=OWNER@', token).expect(200);
        expect(res.body).toMatchObject({
          data: {
            totalCount: 1,
            items: [{ queuedEmailId: 2, status: 'Sent', sentTries: 1 }],
          },
        });
        await emails('get', '?status=Lost', token).expect(400);

        res = await emails('get', '/1', token).expect(200);
        expect(res.body).toMatchObject({
          message: 'Email',
          data: {
            queuedEmailId: 1,
            html: expect.stringContaining('RS-000001') as unknown,
            text: expect.stringContaining('RS-000001') as unknown,
          },
        });
        res = await emails('get', '/99', token).expect(404);
        expect(res.body).toMatchObject({ message: 'Email not found' });

        // Sent again as a copy, due now; the original keeps its history.
        res = await emails('post', '/1/requeue', token).expect(200);
        expect(res.body).toMatchObject({
          message: 'Email queued again',
          data: {
            queuedEmailId: 3,
            status: 'Queued',
            sentTries: 0,
            to: 'jane@example.com',
            subject: 'Order RS-000001 received',
            orderId: 1,
          },
        });
        res = await job(CRON).expect(200);
        expect(res.body).toMatchObject({ data: { sent: 1, failed: 0 } });
        expect(emailSender.sent.map(({ to }) => to)).toStrictEqual([
          'owner@rsstationers.test',
          'jane@example.com',
        ]);
        await emails('post', '/99/requeue', token).expect(404);
      });
    });
  });

  /** The product ids of a storefront product list. */
  const ids = (body: unknown) =>
    (
      body as { Data: { Products: { Items: { Id: number }[] } } }
    ).Data.Products.Items.map((item) => item.Id);

  describe('/api/v1/catalog', () => {
    const get = (path: string) =>
      request(http).get(`/api/v1${path}`).set('deviceId', DEVICE_ID);
    const stationeryLink = {
      Id: 1,
      Name: 'Stationery',
      SeName: 'stationery',
      PictureUrl: null,
    };
    const notebooksLink = {
      Id: 4,
      Name: 'Notebooks',
      SeName: 'notebooks',
      PictureUrl: 'https://cdn.test/nb.png',
    };
    const erasersLink = {
      Id: 5,
      Name: 'Erasers',
      SeName: 'erasers',
      PictureUrl: null,
    };
    const eraserOverview = {
      Id: 1003,
      Name: 'Dust-Free Eraser',
      SeName: 'dust-free-eraser',
      ShortDescription: 'Soft eraser that leaves no dust',
      Sku: 'ER-DF',
      DefaultPictureModel: {
        Id: 1,
        ImageUrl: 'https://cdn.test/eraser.jpg',
        ThumbImageUrl: 'https://cdn.test/eraser.jpg',
        FullSizeImageUrl: 'https://cdn.test/eraser-full.jpg',
        Title: 'eraser',
        AlternateText: null,
      },
      Price: 15,
      FormattedPrice: 'tk 15.00',
      OldPrice: 20,
      FormattedOldPrice: 'tk 20.00',
      Discount: 25,
      DiscountValue: 5,
      FormattedDiscountValue: 'tk 5.00',
      PriceFrom: false,
      InStock: true,
      MarkAsNew: false,
      IsFreeShipping: false,
      DisableBuyButton: false,
      RequiresAttributes: false,
    };
    const notebookOverview = {
      Id: 1002,
      Name: 'A5 Spiral Notebook',
      SeName: 'a5-spiral-notebook',
      ShortDescription: null,
      Sku: 'NB-A5',
      DefaultPictureModel: null,
      Price: 120,
      FormattedPrice: 'From tk 120.00',
      OldPrice: null,
      FormattedOldPrice: null,
      Discount: 0,
      DiscountValue: 0,
      FormattedDiscountValue: null,
      PriceFrom: true,
      InStock: true,
      MarkAsNew: true,
      IsFreeShipping: false,
      DisableBuyButton: false,
      RequiresAttributes: true,
    };

    it('GET categories returns the visible categories as a tree', async () => {
      const res = await get('/catalog/categories').expect(200);
      const node = (
        link: object,
        change: object = {},
        SubCategories: object[] = [],
      ) => ({
        ...link,
        IncludeInTopMenu: true,
        ShowOnHomepage: false,
        SubCategories,
        ...change,
      });

      expect(res.body).toStrictEqual({
        Data: [
          node(stationeryLink, { ShowOnHomepage: true }, [
            node(notebooksLink),
            node(erasersLink, { IncludeInTopMenu: false }),
          ]),
          node({
            Id: 2,
            Name: 'Footwear',
            SeName: 'footwear',
            PictureUrl: null,
          }),
        ],
        Message: '',
        ErrorList: [''],
      });
    });

    it('GET a category page lists the products of the category and its subcategories', async () => {
      const res = await get('/catalog/category/1/products').expect(200);

      expect(res.body).toStrictEqual({
        Data: {
          Id: 1,
          Name: 'Stationery',
          SeName: 'stationery',
          Description: null,
          PictureUrl: null,
          Breadcrumb: [stationeryLink],
          SubCategories: [notebooksLink, erasersLink],
          Products: {
            Items: [notebookOverview, eraserOverview],
            PageNumber: 1,
            PageSize: 20,
            TotalItems: 2,
            TotalPages: 1,
          },
          Filters: {
            PriceRange: { Min: 15, Max: 120 },
            Manufacturers: [{ Id: 6, Name: 'Matador' }],
            Specifications: [{ Name: 'Material', Values: ['Rubber'] }],
          },
        },
        Message: '',
        ErrorList: [''],
      });
    });

    it('GET a subcategory page shows its breadcrumb', async () => {
      const res = await get('/catalog/category/4/products').expect(200);

      expect(res.body).toMatchObject({
        Data: {
          Breadcrumb: [stationeryLink, notebooksLink],
          SubCategories: [],
          Products: { Items: [notebookOverview], TotalItems: 1 },
        },
      });
    });

    it('sorts, pages and filters a category page, offering every filter whatever is applied', async () => {
      const list = (query: string) =>
        get(`/catalog/category/1/products?${query}`).expect(200);

      expect(ids((await list('OrderBy=10')).body)).toEqual([1003, 1002]);
      expect(ids((await list('OrderBy=11')).body)).toEqual([1002, 1003]);
      expect(ids((await list('OrderBy=5')).body)).toEqual([1002, 1003]);
      expect(ids((await list('OrderBy=6')).body)).toEqual([1003, 1002]);

      const second = await list('PageSize=1&PageNumber=2');
      expect(second.body).toMatchObject({
        Data: {
          Products: {
            Items: [{ Id: 1003 }],
            PageNumber: 2,
            PageSize: 1,
            TotalItems: 2,
            TotalPages: 2,
          },
        },
      });

      expect(ids((await list('PriceMin=100&PriceMax=200')).body)).toEqual([
        1002,
      ]);
      expect(ids((await list('ManufacturerIds=6,9')).body)).toEqual([1003]);
      expect(ids((await list('Spec=Material:Rubber')).body)).toEqual([1003]);
      const none = await list('Spec=Material:Paper&Spec=Material:Felt');
      expect(none.body).toMatchObject({
        Data: {
          Products: { Items: [], TotalItems: 0, TotalPages: 0 },
          Filters: {
            PriceRange: { Min: 15, Max: 120 },
            Manufacturers: [{ Id: 6, Name: 'Matador' }],
          },
        },
      });
    });

    it('leaves hidden and deleted products out of every list', async () => {
      productRepository.update(1003, { published: false });
      productRepository.update(1002, { deleted: true });

      const res = await get('/catalog/category/1/products').expect(200);
      expect(res.body).toMatchObject({
        Data: {
          Products: { Items: [], TotalItems: 0 },
          Filters: { PriceRange: null, Manufacturers: [], Specifications: [] },
        },
      });
    });

    it.each([
      [6, 'unpublished'],
      [7, 'under an unpublished category'],
      [99, 'unknown'],
    ])('returns 404 for category %i (%s)', async (categoryId) => {
      const res = await get(`/catalog/category/${categoryId}/products`).expect(
        404,
      );
      expectAppError(res.body, 'Category not found', [
        `There is no category with id ${categoryId}`,
      ]);
    });

    it('returns 400 for an invalid query', async () => {
      const res = await get(
        '/catalog/category/1/products?OrderBy=3&PageSize=101&Spec=Material',
      ).expect(400);
      const { ErrorList } = res.body as { ErrorList: string[] };

      expect(res.body).toMatchObject({
        Data: null,
        Message: 'Validation failed',
      });
      expect(ErrorList).toEqual(
        expect.arrayContaining([
          'PageSize must not be greater than 100',
          'each value in Spec must look like Name:Value',
        ]),
      );
      expect(ErrorList).toHaveLength(3);

      await get('/catalog/category/abc/products').expect(400);
      await request(http).get('/api/v1/catalog/categories').expect(400);
    });

    it('GET manufacturers returns the published brands in display order', async () => {
      const res = await get('/catalog/manufacturers').expect(200);

      expect(res.body).toStrictEqual({
        Data: [
          {
            Id: 5,
            Name: 'Bata',
            SeName: 'bata',
            Description: null,
            PictureUrl: null,
          },
          {
            Id: 6,
            Name: 'Matador',
            SeName: 'matador',
            Description: '<p>Pens, erasers and more.</p>',
            PictureUrl: 'https://cdn.test/matador.png',
          },
        ],
        Message: '',
        ErrorList: [''],
      });
    });

    it('GET a brand page lists its products, with no brand filter', async () => {
      const res = await get('/catalog/manufacturer/6/products').expect(200);

      expect(res.body).toStrictEqual({
        Data: {
          Id: 6,
          Name: 'Matador',
          SeName: 'matador',
          Description: '<p>Pens, erasers and more.</p>',
          PictureUrl: 'https://cdn.test/matador.png',
          Products: {
            Items: [eraserOverview],
            PageNumber: 1,
            PageSize: 20,
            TotalItems: 1,
            TotalPages: 1,
          },
          Filters: {
            PriceRange: { Min: 15, Max: 15 },
            Manufacturers: [],
            Specifications: [{ Name: 'Material', Values: ['Rubber'] }],
          },
        },
        Message: '',
        ErrorList: [''],
      });

      const missing = await get('/catalog/manufacturer/99/products').expect(
        404,
      );
      expectAppError(missing.body, 'Manufacturer not found', [
        'There is no manufacturer with id 99',
      ]);
    });

    it('GET search finds products by name, SKU or tag, each at its lowest price', async () => {
      const res = await get('/catalog/search?q=sneaker').expect(200);

      expect(res.body).toMatchObject({
        Data: {
          Q: 'sneaker',
          Products: {
            Items: [
              {
                Id: 1001,
                Price: 1300,
                FormattedPrice: 'From tk 1,300.00',
                OldPrice: 1500,
                Discount: 13,
                PriceFrom: true,
                RequiresAttributes: true,
                DefaultPictureModel: { Id: 1 },
              },
            ],
            TotalItems: 1,
          },
          Filters: { Manufacturers: [{ Id: 5, Name: 'Bata' }] },
        },
        Message: '',
      });

      // The sneaker is tagged "Back to School".
      expect(
        ids((await get('/catalog/search?q=school').expect(200)).body),
      ).toEqual([1003, 1001]);
    });

    it('GET search requires q of 2 to 200 characters', async () => {
      const short = await get('/catalog/search?q=%20e%20').expect(400);
      expectAppError(short.body, 'Validation failed', [
        'q must be longer than or equal to 2 characters',
      ]);
      await get('/catalog/search').expect(400);
    });

    it('GET /home/featuredproducts lists the featured products in display order', async () => {
      const res = await get('/home/featuredproducts').expect(200);

      expect(res.body).toMatchObject({
        Data: [notebookOverview, { Id: 1001, PriceFrom: true }],
        Message: '',
        ErrorList: [''],
      });
      expect((res.body as { Data: unknown[] }).Data).toHaveLength(2);
    });
  });

  describe('/api/v1/admin catalog', () => {
    type Method = 'get' | 'post' | 'put' | 'delete';
    const call = (
      method: Method,
      path: string,
      token?: string,
      body?: object,
    ) => {
      let req = request(http)
        [method](`/api/v1/admin${path}`)
        .set('deviceId', DEVICE_ID);
      if (token) req = req.set('Token', token);
      return body ? req.send(body) : req;
    };
    const storefront = (path: string) =>
      request(http).get(`/api/v1${path}`).set('deviceId', DEVICE_ID);
    /** Registers Jane (customer 1) and makes her an administrator. */
    const adminToken = async () => {
      const token = await registerCustomer();
      customerRepository.setRoles(1, ['Registered', 'Administrators']);
      return token;
    };
    const ok = (message: string, data: unknown) => ({
      success: true,
      message,
      data,
      timestamp: expect.any(String) as unknown,
    });
    const failure = (
      statusCode: number,
      message: string,
      errors: string[],
    ) => ({
      success: false,
      statusCode,
      message,
      errors,
    });

    it.each(['/categories', '/manufacturers', '/products'])(
      '%s requires a Token and the ManageCatalog permission',
      async (path) => {
        await call('get', path).expect(401);
        const customer = await registerCustomer();
        await call('get', path, customer).expect(403);
        await call('post', path, customer, { name: 'X', price: 1 }).expect(403);
      },
    );

    describe('POST /api/v1/admin/pictures', () => {
      /** A PNG: its signature, then anything. */
      const PNG = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(24),
      ]);
      const upload = (token?: string) => {
        const req = request(http)
          .post('/api/v1/admin/pictures')
          .set('deviceId', DEVICE_ID);
        return token ? req.set('Token', token) : req;
      };

      it('stores a picture and returns its URLs, for the ManageCatalog permission', async () => {
        await upload().attach('file', PNG, 'pen.png').expect(401);
        const customer = await registerCustomer();
        await upload(customer).attach('file', PNG, 'pen.png').expect(403);
        customerRepository.setRoles(1, ['Registered', 'Administrators']);

        // The content decides the type, not the name or content type sent.
        const res = await upload(customer)
          .attach('file', PNG, {
            filename: 'pen.jpg',
            contentType: 'image/jpeg',
          })
          .expect(201);
        expect(res.body).toStrictEqual(
          ok('Picture uploaded', {
            publicId: 'rs-stationers/picture-1',
            imageUrl:
              'https://res.cloudinary.test/image/upload/v1/rs-stationers/picture-1?size=600',
            thumbImageUrl:
              'https://res.cloudinary.test/image/upload/v1/rs-stationers/picture-1?size=150',
            fullSizeImageUrl:
              'https://res.cloudinary.test/image/upload/v1/rs-stationers/picture-1',
            width: 640,
            height: 480,
            contentType: 'image/png',
            size: 32,
          }),
        );
        expect(pictureStorage.stored).toHaveLength(1);
        expect(Buffer.from(pictureStorage.stored[0].bytes)).toEqual(PNG);
        expect(activityLogRepository.entries).toMatchObject([
          { summary: 'Upload a picture', permission: 'ManageCatalog' },
        ]);
      });

      it('takes one JPEG, PNG, WebP or GIF picture of at most 4 MB', async () => {
        const token = await adminToken();

        let res = await upload(token).expect(400);
        expect(res.body).toMatchObject(
          failure(400, 'No picture was sent', [
            'Send the picture as the multipart field "file"',
          ]),
        );
        res = await upload(token)
          .attach('file', Buffer.from('<svg/>'), {
            filename: 'pen.png',
            contentType: 'image/png',
          })
          .expect(400);
        expect(res.body).toMatchObject(
          failure(400, 'The file is not a picture', [
            'Send a JPEG, PNG, WebP or GIF picture',
          ]),
        );
        await upload(token).attach('picture', PNG, 'pen.png').expect(400);
        await upload(token)
          .field('title', 'Pen')
          .attach('file', PNG, 'pen.png')
          .expect(400);

        const tooLarge = Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]);
        res = await upload(token)
          .attach('file', tooLarge, 'pen.png')
          .expect(413);
        expect(res.body).toMatchObject({ success: false, statusCode: 413 });

        pictureStorage.enabled = false;
        res = await upload(token).attach('file', PNG, 'pen.png').expect(503);
        expect(res.body).toMatchObject(
          failure(503, 'Picture uploads are not available', [
            'Set CLOUDINARY_URL to store pictures',
          ]),
        );
        expect(pictureStorage.stored).toHaveLength(0);
      });
    });

    describe('categories', () => {
      it('lists every category, published or not, in display order', async () => {
        const res = await call('get', '/categories', await adminToken()).expect(
          200,
        );
        const { data } = res.body as { data: { categoryId: number }[] };

        expect(res.body).toMatchObject({
          success: true,
          message: 'Categories',
        });
        expect(data.map((category) => category.categoryId)).toEqual([
          4, 7, 1, 5, 2, 6,
        ]);
        expect(data[5]).toStrictEqual({
          categoryId: 6,
          name: 'Archive',
          seName: 'archive',
          description: null,
          parentCategoryId: 1,
          pictureUrl: null,
          published: false,
          displayOrder: 2,
          showOnHomepage: false,
          includeInTopMenu: true,
          createdAt: null,
          updatedAt: null,
        });
      });

      it('creates a category that then shows in the menu', async () => {
        const token = await adminToken();

        const res = await call('post', '/categories', token, {
          name: 'Gel Pens',
          parentCategoryId: 1,
        }).expect(201);
        expect(res.body).toStrictEqual(
          ok('Category created', {
            categoryId: 8,
            name: 'Gel Pens',
            seName: 'gel-pens',
            description: null,
            parentCategoryId: 1,
            pictureUrl: null,
            published: true,
            displayOrder: 0,
            showOnHomepage: false,
            includeInTopMenu: true,
            createdAt: expect.any(String) as unknown,
            updatedAt: null,
          }),
        );

        const menu = await storefront('/catalog/categories').expect(200);
        expect(menu.body).toMatchObject({
          Data: [
            { Id: 1, SubCategories: [{ Id: 8 }, { Id: 4 }, { Id: 5 }] },
            { Id: 2 },
          ],
        });
        await call('get', '/categories/8', token).expect(200);
      });

      it('refuses a seName in use, a missing parent and a cycle', async () => {
        const token = await adminToken();

        // A seName made from the name is numbered; one given must be free,
        // across categories, brands and products.
        const numbered = await call('post', '/categories', token, {
          name: 'Notebooks',
        }).expect(201);
        expect(numbered.body).toMatchObject({
          data: { name: 'Notebooks', seName: 'notebooks-2' },
        });
        const taken = await call('post', '/categories', token, {
          name: 'Exercise books',
          seName: 'notebooks',
        }).expect(409);
        expect(taken.body).toMatchObject(
          failure(409, 'SeName is already in use', [
            'Another category uses the seName notebooks',
          ]),
        );
        const brands = await call('post', '/categories', token, {
          name: 'Bata shoes',
          seName: 'bata',
        }).expect(409);
        expect(brands.body).toMatchObject(
          failure(409, 'SeName is already in use', [
            'A manufacturer uses the seName bata',
          ]),
        );

        const invalid = await call('put', '/categories/1', token, {
          name: 'Stationery',
          parentCategoryId: 4,
        }).expect(400);
        expect(invalid.body).toMatchObject(
          failure(400, 'The category is not valid', [
            'A category cannot be placed under itself or one of its subcategories',
          ]),
        );

        const orphan = await call('post', '/categories', token, {
          name: 'Pens',
          parentCategoryId: 99,
        }).expect(400);
        expect(orphan.body).toMatchObject(
          failure(400, 'The category is not valid', [
            'Parent category 99 does not exist',
          ]),
        );

        const unnamed = await call('post', '/categories', token, {}).expect(
          400,
        );
        expect(unnamed.body).toMatchObject({
          success: false,
          message: 'Validation failed',
        });
      });

      it('updates a category, and hides it from the store when unpublished', async () => {
        const token = await adminToken();

        const res = await call('put', '/categories/5', token, {
          name: 'Erasers',
          published: false,
        }).expect(200);
        expect(res.body).toMatchObject(
          ok('Category saved', { categoryId: 5, published: false }),
        );
        await storefront('/catalog/category/5/products').expect(404);

        const missing = await call('put', '/categories/99', token, {
          name: 'X',
        }).expect(404);
        expect(missing.body).toMatchObject(
          failure(404, 'Category not found', [
            'There is no category with id 99',
          ]),
        );
      });

      it('deletes a category, moving its subcategories up and taking it off products', async () => {
        const token = await adminToken();

        await call('delete', '/categories/5', token).expect(200);
        expect(
          ids(
            (await storefront('/catalog/category/1/products').expect(200)).body,
          ),
        ).toEqual([1002]);
        const eraserRes = await call('get', '/products/1003', token).expect(
          200,
        );
        expect(eraserRes.body).toMatchObject({ data: { categoryIds: [] } });

        const res = await call('delete', '/categories/1', token).expect(200);
        expect(res.body).toStrictEqual(ok('Category deleted', null));
        const menu = await storefront('/catalog/categories').expect(200);
        expect(
          (menu.body as { Data: { Id: number }[] }).Data.map((c) => c.Id),
        ).toEqual([4, 2]);

        await call('get', '/categories/1', token).expect(404);
        await call('delete', '/categories/1', token).expect(404);
      });
    });

    describe('manufacturers', () => {
      it('creates, updates and deletes a brand, reflected in the store', async () => {
        const token = await adminToken();

        const created = await call('post', '/manufacturers', token, {
          name: 'Faber Castell',
          description: '<p>Pencils</p>',
        }).expect(201);
        expect(created.body).toStrictEqual(
          ok('Manufacturer created', {
            manufacturerId: 7,
            name: 'Faber Castell',
            seName: 'faber-castell',
            description: '<p>Pencils</p>',
            pictureUrl: null,
            published: true,
            displayOrder: 0,
            createdAt: expect.any(String) as unknown,
            updatedAt: null,
          }),
        );
        const brands = async () =>
          (
            (await storefront('/catalog/manufacturers').expect(200)).body as {
              Data: { Id: number }[];
            }
          ).Data.map((brand) => brand.Id);
        expect(await brands()).toEqual([5, 7, 6]);

        const list = await call('get', '/manufacturers', token).expect(200);
        expect(list.body).toMatchObject({ message: 'Manufacturers' });

        await call('put', '/manufacturers/6', token, {
          name: 'Matador',
          published: false,
        }).expect(200);
        expect(await brands()).toEqual([5, 7]);
        await storefront('/catalog/manufacturer/6/products').expect(404);

        const taken = await call('put', '/manufacturers/7', token, {
          name: 'Faber Castell',
          seName: 'Bata',
        }).expect(409);
        expect(taken.body).toMatchObject(
          failure(409, 'SeName is already in use', [
            'Another manufacturer uses the seName bata',
          ]),
        );

        const deleted = await call('delete', '/manufacturers/6', token).expect(
          200,
        );
        expect(deleted.body).toStrictEqual(ok('Manufacturer deleted', null));
        // A deleted brand keeps its seName.
        const again = await call('post', '/manufacturers', token, {
          name: 'Matador',
        }).expect(201);
        expect(again.body).toMatchObject({ data: { seName: 'matador-2' } });
        const eraserRes = await call('get', '/products/1003', token).expect(
          200,
        );
        expect(eraserRes.body).toMatchObject({ data: { manufacturerIds: [] } });
        await call('get', '/manufacturers/6', token).expect(404);
      });
    });

    describe('products', () => {
      const pencil = {
        name: 'HB Pencil',
        price: 10,
        stockQuantity: 100,
        categoryIds: [4],
        manufacturerIds: [6],
        attributes: [
          {
            attributeId: 1,
            name: 'Lead',
            isRequired: true,
            values: [
              { valueId: 1, name: 'HB' },
              { valueId: 2, name: '2B', priceAdjustment: 2 },
            ],
          },
        ],
        combinations: [
          { attributes: [{ attributeId: 1, valueId: 1 }], stockQuantity: 40 },
          { attributes: [{ attributeId: 1, valueId: 2 }], stockQuantity: 0 },
        ],
      };

      it('exports the products that pass the filters as CSV', async () => {
        const token = await adminToken();
        await call('post', '/products', token, {
          ...pencil,
          name: '@SUM(1+1)',
        }).expect(201);

        const res = await call('get', '/products/export?q=sum', token).expect(
          200,
        );

        expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
        expect(res.headers['content-disposition']).toMatch(
          /^attachment; filename="products-\d{4}-\d{2}-\d{2}\.csv"$/,
        );
        const lines = res.text.split('\r\n');
        expect(lines).toEqual([
          '\uFEFFproductId,name,sku,seName,published,price,oldPrice,stockQuantity,combinationStock,categoryIds,manufacturerIds,showOnHomepage,markAsNew,isFreeShipping,createdAt,updatedAt',
          expect.stringMatching(
            /^\d+,'@SUM\(1\+1\),,[^,]+,(true|false),10,,100,40,4,6,/,
          ),
          '',
        ]);
        expect(activityLogRepository.entries).toContainEqual(
          expect.objectContaining({
            permission: 'ManageCatalog',
            route: '/api/v1/admin/products/export',
            query: { q: 'sum' },
          }),
        );
        await call('get', '/products/export?published=maybe', token).expect(
          400,
        );
      });

      it('lists products newest first, with filters', async () => {
        const token = await adminToken();
        const list = (query = '') =>
          call('get', `/products${query}`, token).expect(200);

        const res = await list();
        expect(res.body).toMatchObject(
          ok('Products', {
            items: [
              { productId: 1003, stockQuantity: 500, hasCombinations: false },
              { productId: 1002 },
              {
                productId: 1001,
                name: 'Classic Canvas Sneaker',
                seName: 'classic-canvas-sneaker',
                sku: 'SNK',
                price: 1450,
                published: true,
                stockQuantity: 35,
                hasCombinations: true,
                categoryIds: [2],
                manufacturerIds: [5],
                updatedAt: null,
              },
            ],
            pageNumber: 1,
            pageSize: 20,
            totalCount: 3,
            totalPages: 1,
          }),
        );

        const idsOf = (body: unknown) =>
          (body as { data: { items: { productId: number }[] } }).data.items.map(
            (item) => item.productId,
          );
        expect(idsOf((await list('?q=nb-a5')).body)).toEqual([1002]);
        expect(idsOf((await list('?categoryId=5')).body)).toEqual([1003]);
        expect(idsOf((await list('?manufacturerId=5')).body)).toEqual([1001]);
        expect(idsOf((await list('?published=false')).body)).toEqual([]);
        expect(idsOf((await list('?pageSize=2&pageNumber=2')).body)).toEqual([
          1001,
        ]);
        await call('get', '/products?published=yes', token).expect(400);
      });

      it('returns everything stored about a product', async () => {
        const res = await call(
          'get',
          '/products/1001',
          await adminToken(),
        ).expect(200);

        expect(res.body).toMatchObject(
          ok('Product', {
            productId: 1001,
            categoryIds: [2],
            combinations: expect.arrayContaining([
              expect.objectContaining({
                attributesKey: '1:12|2:21',
                overriddenPrice: 1300,
              }),
            ]) as unknown,
          }),
        );
        expect(
          (res.body as { data: Record<string, unknown> }).data,
        ).not.toHaveProperty('deleted');
      });

      it('creates a product that then shows in the store', async () => {
        const token = await adminToken();

        const res = await call('post', '/products', token, pencil).expect(201);
        expect(res.body).toMatchObject(
          ok('Product created', {
            productId: 1004,
            seName: 'hb-pencil',
            published: true,
            orderMinimumQuantity: 1,
            combinations: [
              { attributesKey: '1:1', stockQuantity: 40 },
              { attributesKey: '1:2', stockQuantity: 0 },
            ],
          }),
        );

        const page = await storefront('/catalog/category/4/products').expect(
          200,
        );
        expect(page.body).toMatchObject({
          Data: {
            Products: {
              Items: [
                { Id: 1002 },
                {
                  Id: 1004,
                  Price: 10,
                  FormattedPrice: 'From tk 10.00',
                  PriceFrom: true,
                  InStock: true,
                },
              ],
            },
          },
        });
        await storefront('/product/1004').expect(200);
      });

      it('refuses an invalid product, listing every problem', async () => {
        const token = await adminToken();

        const res = await call('post', '/products', token, {
          ...pencil,
          orderMinimumQuantity: 5,
          orderMaximumQuantity: 2,
          categoryIds: [99],
          manufacturerIds: [7],
          combinations: [{ attributes: [{ attributeId: 1, valueId: 3 }] }],
        }).expect(400);
        expect(res.body).toMatchObject(
          failure(400, 'The product is not valid', [
            'The minimum quantity (5) is above the maximum (2)',
            'Combination 1 uses value 3, which attribute 1 does not have',
            'Category 99 does not exist',
            'Manufacturer 7 does not exist',
          ]),
        );

        const taken = await call('post', '/products', token, {
          name: 'A5 Spiral Notebook (pack of 3)',
          seName: 'a5-spiral-notebook',
          price: 1,
        }).expect(409);
        expect(taken.body).toMatchObject(
          failure(409, 'SeName is already in use', [
            'Another product uses the seName a5-spiral-notebook',
          ]),
        );
        // Named like a category: its seName is numbered, so both keep a URL.
        const numbered = await call('post', '/products', token, {
          name: 'Notebooks',
          price: 1,
        }).expect(201);
        expect(numbered.body).toMatchObject({
          data: { seName: 'notebooks-2' },
        });

        const malformed = await call('post', '/products', token, {
          price: -1,
        }).expect(400);
        expect(malformed.body).toMatchObject({
          success: false,
          message: 'Validation failed',
        });
        await call('post', '/products', token, pencil).expect(201);
      });

      it('replaces a product: what is left out takes its default', async () => {
        const token = await adminToken();

        const res = await call('put', '/products/1002', token, {
          name: 'A5 Spiral Notebook',
          price: 130,
          stockQuantity: 10,
          categoryIds: [4],
        }).expect(200);
        expect(res.body).toMatchObject(
          ok('Product saved', {
            productId: 1002,
            price: 130,
            attributes: [],
            markAsNew: false,
            showOnHomepage: false,
          }),
        );

        const page = await storefront('/catalog/category/4/products').expect(
          200,
        );
        expect(page.body).toMatchObject({
          Data: {
            Products: {
              Items: [
                { Id: 1002, FormattedPrice: 'tk 130.00', PriceFrom: false },
              ],
            },
          },
        });
        await call('put', '/products/99', token, pencil).expect(404);
      });

      it('keeps the seName, published flag and stock an edit leaves out', async () => {
        const token = await adminToken();
        await call('put', '/products/1002/published', token, {
          published: false,
        }).expect(200);

        const res = await call('put', '/products/1002', token, {
          name: 'Spiral Notebook',
          price: 130,
        }).expect(200);
        expect(res.body).toMatchObject(
          ok('Product saved', {
            productId: 1002,
            name: 'Spiral Notebook',
            seName: 'a5-spiral-notebook',
            published: false,
            stockQuantity: 250,
          }),
        );
      });

      it('publishes and hides a product', async () => {
        const token = await adminToken();

        const hidden = await call('put', '/products/1001/published', token, {
          published: false,
        }).expect(200);
        expect(hidden.body).toMatchObject(
          ok('Product saved', { productId: 1001, published: false }),
        );
        expect(
          ids((await storefront('/catalog/search?q=sneaker').expect(200)).body),
        ).toEqual([]);
        await storefront('/product/1001').expect(404);

        await call('put', '/products/1001/published', token, {
          published: true,
        }).expect(200);
        await storefront('/product/1001').expect(200);
        await call('put', '/products/1001/published', token, {}).expect(400);
      });

      it('sets the stock of a combination or of a product without combinations', async () => {
        const token = await adminToken();

        const res = await call('put', '/products/1001/stock', token, {
          stockQuantity: 9,
          attributes: [
            { attributeId: 2, valueId: 22 },
            { attributeId: 1, valueId: 13 },
          ],
        }).expect(200);
        const { data } = res.body as {
          data: {
            combinations: { attributesKey: string; stockQuantity: number }[];
          };
        };
        expect(res.body).toMatchObject({
          success: true,
          message: 'Stock saved',
        });
        expect(
          data.combinations.find((c) => c.attributesKey === '1:13|2:22'),
        ).toMatchObject({ stockQuantity: 9 });

        const noCombination = await call('put', '/products/1001/stock', token, {
          stockQuantity: 9,
          attributes: [
            { attributeId: 1, valueId: 13 },
            { attributeId: 2, valueId: 23 },
          ],
        }).expect(400);
        expect(noCombination.body).toMatchObject(
          failure(400, 'The product is not valid', [
            'The product has no combination 1:13|2:23',
          ]),
        );
        await call('put', '/products/1001/stock', token, {
          stockQuantity: 9,
        }).expect(400);

        await call('put', '/products/1003/stock', token, {
          stockQuantity: 0,
        }).expect(200);
        const page = await storefront('/catalog/category/5/products').expect(
          200,
        );
        expect(page.body).toMatchObject({
          Data: { Products: { Items: [{ Id: 1003, InStock: false }] } },
        });
        await call('put', '/products/1003/stock', token, {
          stockQuantity: -1,
        }).expect(400);
      });

      it('deletes a product: it leaves the store and the admin lists', async () => {
        const token = await adminToken();

        const res = await call('delete', '/products/1003', token).expect(200);
        expect(res.body).toStrictEqual(ok('Product deleted', null));
        expect(
          ids((await storefront('/catalog/search?q=eraser').expect(200)).body),
        ).toEqual([]);
        const missing = await call('get', '/products/1003', token).expect(404);
        expect(missing.body).toMatchObject(
          failure(404, 'Product not found', [
            'There is no product with id 1003',
          ]),
        );
        await call('delete', '/products/1003', token).expect(404);
        await call('get', '/products/abc', token).expect(400);
      });
    });
  });

  describe('client headers on a route that requires a customer', () => {
    it('returns 401 without a Token', async () => {
      const res = await request(http)
        .get('/api/v1/admin/e2e-sample/me')
        .set('deviceId', DEVICE_ID)
        .expect(401);

      expect(res.body).toMatchObject({ success: false, statusCode: 401 });
    });

    it('exposes the customer and client info to the handler', async () => {
      const res = await request(http)
        .get('/api/v1/admin/e2e-sample/me')
        .set('deviceId', DEVICE_ID)
        .set('User-Agent', 'rsstationers.flutter/v1')
        .set('Content-Type', 'application/json')
        .set('Token', signToken(6039754))
        .expect(200);

      expect((res.body as { data: unknown }).data).toEqual({
        customer: {
          customerId: 6039754,
          issuedAt: expect.any(Number) as unknown,
        },
        client: {
          deviceId: DEVICE_ID,
          userAgent: 'rsstationers.flutter/v1',
          isMobileApp: true,
        },
      });
    });

    it('allows the custom headers in CORS preflight requests', async () => {
      const res = await request(http)
        .options('/api/v1/home/applandingsettings')
        .set('Origin', 'http://localhost:3001')
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'deviceid,token')
        .expect(204);

      expect(res.headers['access-control-allow-headers']).toBe(
        'deviceid,token',
      );
    });
  });

  describe('error handling', () => {
    it('returns 404 in the error envelope for unknown admin routes', async () => {
      const res = await request(http)
        .get('/api/v1/admin/unknown?q=1')
        .expect(404);

      expect(res.body).toMatchObject({
        success: false,
        statusCode: 404,
        path: '/api/v1/admin/unknown',
      });
    });

    it('serves routes only under the API prefix', async () => {
      await request(http).get('/health').expect(404);
    });

    it('returns 400 with validation messages for invalid bodies', async () => {
      const res = await request(http)
        .post('/api/v1/admin/e2e-sample')
        .send({ name: '', role: 'admin' })
        .expect(400);

      expect(res.body).toMatchObject({
        success: false,
        message: 'Validation failed',
        statusCode: 400,
      });
      expect((res.body as { errors?: string[] }).errors).toEqual(
        expect.arrayContaining([
          'property role should not exist',
          'name should not be empty',
        ]),
      );
    });

    it('returns 400 for malformed JSON', async () => {
      const res = await request(http)
        .post('/api/v1/admin/e2e-sample')
        .set('Content-Type', 'application/json')
        .send('{"name":')
        .expect(400);

      expect(res.body).toMatchObject({ success: false, statusCode: 400 });
    });

    it('answers what never reaches a storefront controller in the mobile envelope', async () => {
      const mobileError = {
        Data: null,
        Message: expect.any(String) as string,
        ErrorList: [expect.any(String) as string],
      };

      const malformed = await request(http)
        .post('/api/v1/customer/login')
        .set('Content-Type', 'application/json')
        .send('{"Email":')
        .expect(400);
      expect(malformed.body).toEqual(mobileError);

      const tooLarge = await request(http)
        .post('/api/v1/shoppingcart/applycoupon')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ CouponCode: 'x'.repeat(200 * 1024) }))
        .expect(413);
      expect(tooLarge.body).toEqual(mobileError);

      const unknown = await request(http)
        .get('/api/v1/no-such-route')
        .expect(404);
      expect(unknown.body).toEqual(mobileError);

      // Admin routes keep the standard envelope.
      const admin = await request(http)
        .post('/api/v1/admin/products')
        .set('Content-Type', 'application/json')
        .send('{"name":')
        .expect(400);
      expect(admin.body).toMatchObject({ success: false, statusCode: 400 });
    });

    it('returns 500 for unexpected errors', async () => {
      const res = await request(http)
        .get('/api/v1/admin/e2e-sample/boom')
        .expect(500);

      expect(res.body).toMatchObject({ success: false, statusCode: 500 });
    });
  });

  describe('security and docs', () => {
    it('sets Helmet security headers', async () => {
      const res = await request(http).get('/api/v1/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('allows configured CORS origins only', async () => {
      const allowed = await request(http)
        .get('/api/v1/health')
        .set('Origin', 'http://localhost:3001');
      expect(allowed.headers['access-control-allow-origin']).toBe(
        'http://localhost:3001',
      );

      const denied = await request(http)
        .get('/api/v1/health')
        .set('Origin', 'https://evil.example');
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('serves Swagger UI with scripts from the CDN the Content-Security-Policy allows', async () => {
      // swagger-ui-dist is not packaged into the Vercel function, so its own
      // files 404 there; the page loads them from the CDN instead.
      const res = await request(http).get('/api/docs').expect(200);
      expect(res.text).toContain(
        'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.35.0/swagger-ui-bundle.min.js',
      );
      expect(res.text).toContain(
        'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.35.0/swagger-ui.min.css',
      );
      expect(res.headers['content-security-policy']).toMatch(
        /script-src 'self' https:\/\/cdnjs\.cloudflare\.com;/,
      );
    });

    it('serves the OpenAPI document with the health endpoint', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;

      expect(document.info).toMatchObject({
        title: 'Rs Stationers API',
        version: '1.0',
      });
      expect(document.paths).toHaveProperty('/api/v1/health');
      expect(document.paths).toHaveProperty('/api/v1/home/applandingsettings');
      expect(document.components?.securitySchemes).toMatchObject({
        deviceId: { type: 'apiKey', in: 'header', name: 'deviceId' },
        token: { type: 'apiKey', in: 'header', name: 'Token' },
      });
      expect(
        document.paths['/api/v1/home/applandingsettings'].get?.security,
      ).toEqual([{ deviceId: [], token: [] }, { deviceId: [] }]);
    });

    it('documents the customer login response with nullable nested properties', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const { get, post } = document.paths['/api/v1/customer/login'];

      expect(get).toMatchObject({
        summary: 'Get customer login configuration',
        tags: ['Customer'],
        security: [{ deviceId: [] }],
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/CustomerLoginFormResponseDto',
                },
              },
            },
          },
        },
      });
      expect(post).toMatchObject({
        summary: 'Customer login',
        tags: ['Customer'],
        security: [{ deviceId: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CustomerLoginRequestDto' },
            },
          },
        },
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/CustomerLoginResponseDto',
                },
              },
            },
          },
        },
      });

      const schemas = document.components?.schemas ?? {};
      const props = (name: string) =>
        (
          schemas[name] as {
            properties: Record<string, { nullable?: boolean }>;
          }
        ).properties;

      expect(Object.keys(props('CustomerLoginResponseDto'))).toEqual([
        'Data',
        'Message',
        'ErrorList',
      ]);
      for (const name of [
        'CustomerLoginResponseDto',
        'CustomerLoginDataDto',
        'CustomerInfoDto',
        'CustomerAddressOptionDto',
        'CustomerLoginFormResponseDto',
        'CustomerLoginFormDto',
      ]) {
        for (const [key, schema] of Object.entries(props(name))) {
          expect({ name, key, nullable: schema.nullable }).toEqual({
            name,
            key,
            nullable: true,
          });
        }
      }
      expect(props('CustomerInfoDto')).toHaveProperty('AvailableCitys');
      expect(props('CustomerLoginFormDto')).toHaveProperty('ChoosenEmail');
    });

    it('documents the customer registration endpoints', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const { get, post } = document.paths['/api/v1/customer/register'];
      const jsonRef = (name: string) => ({
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${name}` },
          },
        },
      });

      expect(get).toMatchObject({
        summary: 'Get customer registration configuration',
        tags: ['Customer'],
        security: [{ deviceId: [] }],
        responses: { 200: jsonRef('CustomerRegisterFormResponseDto') },
      });
      expect(post).toMatchObject({
        summary: 'Customer registration',
        tags: ['Customer'],
        security: [{ deviceId: [] }],
        requestBody: jsonRef('CustomerRegisterRequestDto'),
        responses: { 200: jsonRef('CustomerLoginResponseDto') },
      });

      const schemas = document.components?.schemas ?? {};
      const formProps = (
        schemas.CustomerRegisterFormResponseDto as {
          properties: Record<string, { nullable?: boolean }>;
        }
      ).properties;
      expect(Object.keys(formProps)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(Object.values(formProps).every((p) => p.nullable)).toBe(true);

      const registerForm = schemas.CustomerRegisterFormDto as {
        properties: Record<string, unknown>;
      };
      expect(registerForm.properties.Password).toMatchObject({
        type: 'string',
        minLength: 6,
        maxLength: 128,
      });
      expect(
        (schemas.CustomerInfoDto as { properties: object }).properties,
      ).not.toHaveProperty('Password');
      expect(post?.responses).toMatchObject({
        400: jsonRef('MobileErrorResponseDto'),
        409: jsonRef('MobileErrorResponseDto'),
      });
      expect(schemas.MobileErrorResponseDto).toMatchObject({
        properties: {
          Data: { nullable: true },
          Message: { type: 'string' },
          ErrorList: { type: 'array' },
        },
      });
    });

    it('documents the customer info endpoints', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const { get, post } = document.paths['/api/v1/customer/info'];
      const jsonRef = (name: string) => ({
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${name}` },
          },
        },
      });

      expect(get).toMatchObject({
        summary: 'Get customer info',
        tags: ['Customer'],
        security: [{ deviceId: [], token: [] }],
        responses: { 200: jsonRef('CustomerInfoResponseDto') },
      });
      expect(post).toMatchObject({
        summary: 'Update customer info',
        tags: ['Customer'],
        security: [{ deviceId: [], token: [] }],
        requestBody: jsonRef('CustomerInfoRequestDto'),
        responses: { 200: jsonRef('CustomerInfoResponseDto') },
      });

      const props = (
        document.components?.schemas?.CustomerInfoResponseDto as {
          properties: Record<string, { nullable?: boolean }>;
        }
      ).properties;
      expect(Object.keys(props)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(Object.values(props).every((p) => p.nullable)).toBe(true);
    });

    it('documents the customer logout response', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;

      expect(document.paths['/api/v1/customer/logout'].get).toMatchObject({
        summary: 'Customer Logout',
        tags: ['Customer'],
        // Public: the token is optional, so expired tokens can still sign out.
        security: [{ deviceId: [] }, { deviceId: [], token: [] }],
        responses: {
          200: {
            description: 'Customer logged out successfully.',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/CustomerLogoutResponseDto',
                },
              },
            },
          },
        },
      });
      expect(
        document.components?.schemas?.CustomerLogoutResponseDto,
      ).toMatchObject({
        properties: {
          Message: { type: 'string', nullable: true },
          ErrorList: { type: 'array', nullable: true },
        },
      });
    });

    it('documents the product and shopping cart routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;

      expect(document.tags).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'Product' }),
          expect.objectContaining({ name: 'Shopping cart' }),
        ]),
      );
      expect(document.paths['/api/v1/product/{productId}'].get).toMatchObject({
        summary: 'Get product details',
        tags: ['Product'],
        security: [{ deviceId: [], token: [] }, { deviceId: [] }],
      });
      expect(
        document.paths['/api/v1/product/{productId}/attributechange'].post,
      ).toMatchObject({ tags: ['Product'] });
      expect(document.paths['/api/v1/shoppingcart/items'].post).toMatchObject({
        summary: 'Add a product to the cart',
        tags: ['Shopping cart'],
      });
      const cartRef = {
        200: {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CartResponseDto' },
            },
          },
        },
      };
      const cart = document.paths['/api/v1/shoppingcart'];
      expect(cart.get).toMatchObject({
        summary: 'Get the shopping cart',
        tags: ['Shopping cart'],
        security: [{ deviceId: [], token: [] }, { deviceId: [] }],
        responses: cartRef,
      });
      expect(cart.delete).toMatchObject({
        summary: 'Empty the shopping cart',
        responses: cartRef,
      });
      const item = document.paths['/api/v1/shoppingcart/items/{itemId}'];
      expect(item.put).toMatchObject({
        summary: 'Change the quantity of a cart line',
        parameters: expect.arrayContaining([
          expect.objectContaining({ name: 'itemId', in: 'path' }),
        ]) as unknown,
        responses: { ...cartRef, 404: expect.anything() as unknown },
      });
      expect(item.delete).toMatchObject({
        summary: 'Remove a cart line',
        responses: { ...cartRef, 404: expect.anything() as unknown },
      });
      expect(document.components?.schemas?.CartItemDto).toMatchObject({
        properties: {
          UnitPrice: { type: 'number', nullable: true },
          Warnings: { type: 'array' },
        },
      });
      expect(document.components?.schemas?.ProductDetailsDto).toMatchObject({
        properties: {
          PictureModels: { type: 'array' },
          Discount: { type: 'number' },
          ShareUrl: { type: 'string', nullable: true },
        },
      });
    });

    it('documents the directory and admin settings routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;

      expect(document.paths['/api/v1/directory/districts'].get).toMatchObject({
        summary: 'List districts',
        tags: ['Directory'],
        security: [{ deviceId: [] }],
      });
      expect(
        document.paths['/api/v1/directory/districts/{districtId}/cities'].get,
      ).toMatchObject({ tags: ['Directory'] });

      const { get, put } = document.paths['/api/v1/admin/settings'];
      for (const operation of [get, put]) {
        expect(operation).toMatchObject({
          tags: ['Admin - Settings'],
          security: [{ deviceId: [], token: [] }],
        });
        expect(Object.keys(operation?.responses ?? {})).toEqual(
          expect.arrayContaining(['200', '400', '401', '403']),
        );
      }
    });

    it('documents the wishlist routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const open = [{ deviceId: [], token: [] }, { deviceId: [] }];
      const wishlistRef = {
        200: {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/WishlistResponseDto' },
            },
          },
        },
      };

      expect(document.tags).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'Wishlist' })]),
      );
      expect(document.paths['/api/v1/wishlist'].get).toMatchObject({
        summary: 'Get the wishlist',
        tags: ['Wishlist'],
        security: open,
        responses: wishlistRef,
      });
      expect(document.paths['/api/v1/wishlist/items'].post).toMatchObject({
        summary: 'Add a product to the wishlist',
        tags: ['Wishlist'],
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/AddToWishlistResponseDto',
                },
              },
            },
          },
          404: expect.anything() as unknown,
        },
      });
      expect(
        document.paths['/api/v1/wishlist/items/{itemId}'].delete,
      ).toMatchObject({ tags: ['Wishlist'], responses: wishlistRef });
      expect(
        document.paths['/api/v1/wishlist/items/{itemId}/movetocart'].post,
      ).toMatchObject({
        summary: 'Move a wishlist line to the cart',
        tags: ['Wishlist'],
        responses: { ...wishlistRef, 400: expect.anything() as unknown },
      });
      expect(document.components?.schemas?.WishlistItemDto).toMatchObject({
        properties: {
          UnitPrice: { type: 'number', nullable: true },
          InStock: { type: 'boolean' },
          Warnings: { type: 'array' },
        },
      });
    });

    it('documents the address book, password change and admin customer routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const signedIn = [{ deviceId: [], token: [] }];
      const jsonRef = (name: string) => ({
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${name}` },
          },
        },
      });

      expect(document.tags).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'Admin - Customers' }),
        ]),
      );
      const addresses = document.paths['/api/v1/customer/addresses'];
      expect(addresses.get).toMatchObject({
        summary: 'List the address book',
        tags: ['Customer'],
        security: signedIn,
        responses: { 200: jsonRef('CustomerAddressListResponseDto') },
      });
      expect(addresses.post).toMatchObject({
        summary: 'Add an address',
        requestBody: jsonRef('CustomerAddressRequestDto'),
        responses: { 200: jsonRef('CustomerAddressResponseDto') },
      });
      const address = document.paths['/api/v1/customer/addresses/{addressId}'];
      expect(Object.keys(address).sort()).toEqual(['delete', 'get', 'put']);
      expect(address.delete).toMatchObject({
        responses: {
          200: jsonRef('CustomerAddressListResponseDto'),
          404: expect.anything() as unknown,
        },
      });
      expect(
        document.paths['/api/v1/customer/changepassword'].post,
      ).toMatchObject({
        summary: 'Change password',
        security: signedIn,
        requestBody: jsonRef('CustomerChangePasswordRequestDto'),
        responses: {
          200: jsonRef('CustomerChangePasswordResponseDto'),
          429: expect.anything() as unknown,
        },
      });

      for (const [path, method] of [
        ['/api/v1/admin/customers', 'get'],
        ['/api/v1/admin/customers/{customerId}', 'get'],
        ['/api/v1/admin/customers/{customerId}/roles', 'put'],
        ['/api/v1/admin/customers/{customerId}/active', 'put'],
        ['/api/v1/admin/customers/{customerId}/unlock', 'post'],
      ] as const) {
        expect(document.paths[path][method]).toMatchObject({
          tags: ['Admin - Customers'],
          security: signedIn,
          responses: { 403: expect.anything() as unknown },
        });
      }
      expect(document.components?.schemas?.CustomerRolesFormDto).toMatchObject({
        properties: {
          roles: {
            type: 'array',
            items: { enum: ['Administrators', 'Registered'] },
          },
        },
      });
    });

    it('documents the shipping estimate and admin shipping routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const signedIn = [{ deviceId: [], token: [] }];
      const jsonRef = (name: string) => ({
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${name}` },
          },
        },
      });

      expect(document.tags).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'Admin - Shipping' }),
        ]),
      );
      const estimate =
        document.paths['/api/v1/shoppingcart/estimateshipping'].get;
      expect(estimate).toMatchObject({
        summary: 'Estimate shipping',
        tags: ['Shopping cart'],
        security: [{ deviceId: [], token: [] }, { deviceId: [] }],
        responses: {
          200: jsonRef('EstimateShippingResponseDto'),
          400: expect.anything() as unknown,
        },
      });
      expect(
        estimate?.parameters?.map((p) =>
          'name' in p ? [p.name, p.required] : null,
        ),
      ).toEqual(
        expect.arrayContaining([
          ['DistrictId', true],
          ['AreaId', false],
        ]),
      );

      for (const [path, methods] of [
        ['/api/v1/admin/shipping/methods', ['get', 'post']],
        [
          '/api/v1/admin/shipping/methods/{shippingMethodId}',
          ['delete', 'get', 'put'],
        ],
        ['/api/v1/admin/shipping/rates', ['get', 'post']],
        [
          '/api/v1/admin/shipping/rates/{shippingRateId}',
          ['delete', 'get', 'put'],
        ],
      ] as const) {
        expect(Object.keys(document.paths[path]).sort()).toEqual(methods);
        for (const method of methods) {
          expect(document.paths[path][method]).toMatchObject({
            tags: ['Admin - Shipping'],
            security: signedIn,
            responses: { 403: expect.anything() as unknown },
          });
        }
      }
      expect(document.paths['/api/v1/admin/shipping/rates'].post).toMatchObject(
        {
          requestBody: jsonRef('ShippingRateFormDto'),
          responses: {
            201: jsonRef('AdminShippingRateResponseDto'),
            409: expect.anything() as unknown,
          },
        },
      );
    });

    it('documents the checkout, order and admin order routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const signedIn = [{ deviceId: [], token: [] }];
      const jsonRef = (name: string) => ({
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${name}` },
          },
        },
      });

      expect(document.tags).toEqual(
        expect.arrayContaining(
          ['Checkout', 'Order', 'Admin - Orders'].map((name): unknown =>
            expect.objectContaining({ name }),
          ),
        ),
      );
      expect(document.paths['/api/v1/checkout/summary'].post).toMatchObject({
        summary: 'Checkout summary',
        tags: ['Checkout'],
        security: [{ deviceId: [], token: [] }, { deviceId: [] }],
        requestBody: {
          content: { 'application/json': expect.anything() as unknown },
        },
        responses: {
          200: jsonRef('CheckoutSummaryResponseDto'),
          400: expect.anything() as unknown,
          401: expect.anything() as unknown,
        },
      });
      const confirm = document.paths['/api/v1/checkout/confirm'].post;
      expect(confirm).toMatchObject({
        summary: 'Place the order',
        tags: ['Checkout'],
        responses: {
          200: jsonRef('OrderDetailsResponseDto'),
          409: expect.anything() as unknown,
          503: expect.anything() as unknown,
        },
      });
      expect(
        confirm?.parameters?.map((p) =>
          'name' in p ? [p.name, p.in, p.required] : null,
        ),
      ).toContainEqual(['Idempotency-Key', 'header', true]);

      for (const [path, method, response] of [
        ['/api/v1/order/history', 'get', 'OrderListResponseDto'],
        ['/api/v1/order/{orderId}', 'get', 'OrderDetailsResponseDto'],
        ['/api/v1/order/{orderId}/cancel', 'post', 'OrderDetailsResponseDto'],
        ['/api/v1/order/{orderId}/reorder', 'post', 'ReorderResponseDto'],
      ] as const) {
        expect(document.paths[path][method]).toMatchObject({
          tags: ['Order'],
          security: signedIn,
          responses: { 200: jsonRef(response) },
        });
      }

      for (const [path, method, status] of [
        ['/api/v1/admin/orders', 'get', 200],
        ['/api/v1/admin/orders/{orderId}', 'get', 200],
        ...(
          [
            'confirm',
            'process',
            'ship',
            'deliver',
            'markpaid',
            'cancel',
          ] as const
        ).map(
          (action) =>
            [`/api/v1/admin/orders/{orderId}/${action}`, 'post', 200] as const,
        ),
        ['/api/v1/admin/orders/{orderId}/notes', 'post', 201],
      ] as const) {
        expect(document.paths[path][method]).toMatchObject({
          tags: ['Admin - Orders'],
          security: signedIn,
          responses: {
            [status]: jsonRef(
              path === '/api/v1/admin/orders'
                ? 'AdminOrderPageResponseDto'
                : 'AdminOrderResponseDto',
            ),
            403: expect.anything() as unknown,
          },
        });
      }
    });

    it('documents the catalog and catalog admin routes', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;
      const open = [{ deviceId: [], token: [] }, { deviceId: [] }];

      expect(document.tags).toEqual(
        expect.arrayContaining(
          [
            'Catalog',
            'Admin - Categories',
            'Admin - Manufacturers',
            'Admin - Products',
          ].map((name) => expect.objectContaining({ name }) as unknown),
        ),
      );
      for (const path of [
        '/api/v1/catalog/categories',
        '/api/v1/catalog/category/{categoryId}/products',
        '/api/v1/catalog/manufacturers',
        '/api/v1/catalog/manufacturer/{manufacturerId}/products',
        '/api/v1/catalog/search',
      ]) {
        expect({ path, ...document.paths[path].get }).toMatchObject({
          path,
          tags: ['Catalog'],
          security: open,
        });
      }
      expect(
        document.paths['/api/v1/catalog/category/{categoryId}/products'].get
          ?.parameters,
      ).toEqual(
        expect.arrayContaining(
          ['categoryId', 'PageNumber', 'PageSize', 'OrderBy', 'Spec'].map(
            (name) => expect.objectContaining({ name }) as unknown,
          ),
        ),
      );
      expect(document.paths['/api/v1/home/featuredproducts'].get).toMatchObject(
        {
          tags: ['Home'],
          security: open,
          responses: {
            200: {
              content: {
                'application/json': {
                  schema: {
                    $ref: '#/components/schemas/ProductOverviewListResponseDto',
                  },
                },
              },
            },
          },
        },
      );

      const admin = [
        ['/api/v1/admin/categories', 'Admin - Categories', ['get', 'post']],
        [
          '/api/v1/admin/categories/{categoryId}',
          'Admin - Categories',
          ['get', 'put', 'delete'],
        ],
        [
          '/api/v1/admin/manufacturers',
          'Admin - Manufacturers',
          ['get', 'post'],
        ],
        [
          '/api/v1/admin/manufacturers/{manufacturerId}',
          'Admin - Manufacturers',
          ['get', 'put', 'delete'],
        ],
        ['/api/v1/admin/products', 'Admin - Products', ['get', 'post']],
        [
          '/api/v1/admin/products/{productId}',
          'Admin - Products',
          ['get', 'put', 'delete'],
        ],
        [
          '/api/v1/admin/products/{productId}/published',
          'Admin - Products',
          ['put'],
        ],
        [
          '/api/v1/admin/products/{productId}/stock',
          'Admin - Products',
          ['put'],
        ],
      ] as const;
      for (const [path, tag, methods] of admin) {
        for (const method of methods) {
          const operation = document.paths[path]?.[method];
          expect({ path, method, ...operation }).toMatchObject({
            path,
            method,
            tags: [tag],
            security: [{ deviceId: [], token: [] }],
          });
          expect(Object.keys(operation?.responses ?? {})).toEqual(
            expect.arrayContaining(['401', '403']),
          );
        }
      }
      expect(
        Object.keys(
          document.paths['/api/v1/admin/products'].post?.responses ?? {},
        ),
      ).toEqual(expect.arrayContaining(['201', '400', '409']));
    });

    it('serves Swagger UI with its assets', async () => {
      const page = await request(http).get('/api/docs').expect(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.text).toContain('Rs Stationers API Docs');

      await request(http).get('/api/docs/swagger-ui-bundle.js').expect(200);
      await request(http).get('/api/docs/swagger-ui-init.js').expect(200);
    });
  });
});
