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
  LOGIN_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from '../src/modules/customer/customer.repository.js';
import type {
  CustomerContactField,
  CustomerWithPassword,
} from '../src/modules/customer/customer.repository.js';
import type { CustomerProfile } from '../src/modules/customer/interfaces/customer-profile.interface.js';
import { Counter } from '../src/database/schemas/counter.schema.js';
import { Customer } from '../src/modules/customer/schemas/customer.schema.js';
import { DirectoryRepository } from '../src/modules/directory/directory.repository.js';
import { City } from '../src/modules/directory/schemas/city.schema.js';
import { District } from '../src/modules/directory/schemas/district.schema.js';
import { StoreSettingsRecord } from '../src/modules/settings/schemas/store-settings.schema.js';
import { SettingsRepository } from '../src/modules/settings/settings.repository.js';
import {
  DEFAULT_STORE_SETTINGS,
  type StoreSettings,
} from '../src/modules/settings/store-settings.js';
import { ManufacturerRepository } from '../src/modules/catalog/manufacturer.repository.js';
import { ProductRepository } from '../src/modules/catalog/product.repository.js';
import { Manufacturer } from '../src/modules/catalog/schemas/manufacturer.schema.js';
import { Product } from '../src/modules/catalog/schemas/product.schema.js';
import type { CartOwner } from '../src/modules/shopping-cart/cart-owner.js';
import { ShoppingCartItem } from '../src/modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import {
  type CartLineInput,
  CartLineLimitError,
  ShoppingCartRepository,
  type StoredCartLine,
} from '../src/modules/shopping-cart/shopping-cart.repository.js';
import { bata, notebook, sneaker } from './fixtures/catalog.fixtures.js';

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

@Controller('e2e-sample')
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

/** Stands in for MongoDB: same behaviour as CustomerRepository, kept in memory. */
class InMemoryCustomerRepository implements Pick<
  CustomerRepository,
  | 'create'
  | 'findForLogin'
  | 'recordFailedLogin'
  | 'resetFailedLogins'
  | 'findByCustomerId'
  | 'updateProfile'
  | 'findTakenContactField'
> {
  private customers = new Map<number, CustomerWithPassword>();
  private lastId = 0;

  clear(): void {
    this.customers.clear();
    this.lastId = 0;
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

  create(profile: CustomerProfile, passwordHash: string): Promise<Customer> {
    const now = new Date();
    const customerId = ++this.lastId;
    this.customers.set(customerId, {
      ...profile,
      customerId,
      passwordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
      roles: ['Registered'],
      createdAt: now,
      updatedAt: now,
    });
    return this.findByCustomerId(customerId) as Promise<Customer>;
  }

  findForLogin(email: string): Promise<CustomerWithPassword | null> {
    const customer = [...this.customers.values()].find(
      (c) => c.email === email,
    );
    return Promise.resolve(customer ? structuredClone(customer) : null);
  }

  recordFailedLogin(customerId: number, now: Date): Promise<void> {
    const customer = this.customers.get(customerId);
    if (
      customer &&
      ++customer.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS
    ) {
      customer.failedLoginAttempts = 0;
      customer.lockedUntil = new Date(now.getTime() + LOGIN_LOCKOUT_MS);
    }
    return Promise.resolve();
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
  ): Promise<Customer | null> {
    const customer = this.customers.get(customerId);
    if (!customer) return Promise.resolve(null);
    this.customers.set(customerId, {
      ...customer,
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

/** Stands in for the `products` collection, holding the test fixtures. */
class InMemoryProductRepository implements Pick<
  ProductRepository,
  'findPublished' | 'findPublishedByIds'
> {
  private readonly products = new Map<number, Product>();

  reset(): void {
    this.products.clear();
    for (const product of [sneaker(), notebook()]) {
      this.products.set(product.productId, product);
    }
  }

  /** Changes a product, as an administrator would. */
  update(productId: number, change: Partial<Product>): void {
    const product = this.products.get(productId);
    if (product) this.products.set(productId, { ...product, ...change });
  }

  findPublished(productId: number): Promise<Product | null> {
    const product = this.products.get(productId);
    return Promise.resolve(
      product?.published ? structuredClone(product) : null,
    );
  }

  findPublishedByIds(ids: readonly number[]): Promise<Product[]> {
    return Promise.resolve(
      [...new Set(ids)]
        .map((id) => this.products.get(id))
        .filter((product) => product?.published === true)
        .map((product) => structuredClone(product as Product)),
    );
  }
}

/** Stands in for the `manufacturers` collection. */
class InMemoryManufacturerRepository implements Pick<
  ManufacturerRepository,
  'findPublishedByIds'
> {
  findPublishedByIds(ids: readonly number[]): Promise<Manufacturer[]> {
    return Promise.resolve(
      [bata].filter((m) => ids.includes(m.manufacturerId)),
    );
  }
}

/** Stands in for the `shopping_cart_items` collection. */
class InMemoryShoppingCartRepository implements Pick<
  ShoppingCartRepository,
  | 'findLineQuantity'
  | 'addQuantity'
  | 'mergeLine'
  | 'countProducts'
  | 'findByOwner'
  | 'findLine'
  | 'setQuantity'
  | 'deleteLine'
  | 'deleteByOwner'
> {
  /** Lines in the order they were added, as `find().sort(createdAt)`. */
  private lines: (StoredCartLine & { owner: string })[] = [];
  private nextId = 1;

  clear(): void {
    this.lines = [];
    this.nextId = 1;
  }

  private find(
    owner: CartOwner,
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ) {
    return this.lines.find(
      (candidate) =>
        candidate.owner === owner.key &&
        candidate.productId === line.productId &&
        candidate.attributesKey === line.attributesKey,
    );
  }

  /** Sets the line's quantity, creating it with a new ObjectId-like id. */
  private save(
    owner: CartOwner,
    line: CartLineInput,
    quantity: number,
  ): number {
    const existing = this.find(owner, line);
    if (existing) {
      existing.quantity = quantity;
    } else {
      this.lines.push({
        id: (this.nextId++).toString(16).padStart(24, '0'),
        owner: owner.key,
        productId: line.productId,
        attributes: structuredClone(line.attributes),
        attributesKey: line.attributesKey,
        quantity,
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
    line: Pick<CartLineInput, 'productId' | 'attributesKey'>,
  ): Promise<number> {
    return Promise.resolve(this.find(owner, line)?.quantity ?? 0);
  }

  addQuantity(
    owner: CartOwner,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
  ): Promise<number> {
    const next = (this.find(owner, line)?.quantity ?? 0) + quantity;
    if (next > maxLineQuantity) {
      return Promise.reject(new CartLineLimitError(maxLineQuantity));
    }
    return Promise.resolve(this.save(owner, line, next));
  }

  mergeLine(
    owner: CartOwner,
    line: CartLineInput,
    quantity: number,
    maxLineQuantity: number,
  ): Promise<number> {
    const current = this.find(owner, line)?.quantity ?? 0;
    const next = current + Math.min(quantity, maxLineQuantity);
    return Promise.resolve(
      this.save(
        owner,
        line,
        next > maxLineQuantity ? Math.max(current, maxLineQuantity) : next,
      ),
    );
  }

  countProducts(owner: CartOwner): Promise<number> {
    return Promise.resolve(
      this.lines
        .filter((line) => line.owner === owner.key)
        .reduce((total, line) => total + line.quantity, 0),
    );
  }

  findByOwner(owner: CartOwner): Promise<StoredCartLine[]> {
    return Promise.resolve(
      this.lines
        .filter((line) => line.owner === owner.key)
        .map((line) => this.toStored(line)),
    );
  }

  findLine(owner: CartOwner, lineId: string): Promise<StoredCartLine | null> {
    const line = this.lines.find(
      (candidate) => candidate.owner === owner.key && candidate.id === lineId,
    );
    return Promise.resolve(line ? this.toStored(line) : null);
  }

  setQuantity(
    owner: CartOwner,
    lineId: string,
    quantity: number,
  ): Promise<boolean> {
    const line = this.lines.find(
      (candidate) => candidate.owner === owner.key && candidate.id === lineId,
    );
    if (line) line.quantity = quantity;
    return Promise.resolve(line !== undefined);
  }

  deleteLine(owner: CartOwner, lineId: string): Promise<boolean> {
    const before = this.lines.length;
    this.lines = this.lines.filter(
      (line) => !(line.owner === owner.key && line.id === lineId),
    );
    return Promise.resolve(this.lines.length < before);
  }

  deleteByOwner(owner: CartOwner): Promise<number> {
    const before = this.lines.length;
    this.lines = this.lines.filter((line) => line.owner !== owner.key);
    return Promise.resolve(before - this.lines.length);
  }
}

/** Stands in for the `districts` and `cities` collections. */
class InMemoryDirectoryRepository implements Pick<
  DirectoryRepository,
  'findPublishedDistricts' | 'findPublishedDistrict' | 'findPublishedCities'
> {
  private readonly districts: District[] = [
    { districtId: 14, name: 'Dhaka', published: true, displayOrder: 0 },
    { districtId: 99, name: 'Closed', published: false, displayOrder: 0 },
    { districtId: 10, name: 'Chattogram', published: true, displayOrder: 0 },
  ];
  private readonly cities: City[] = [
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

  private static ordered<T extends { displayOrder: number; name: string }>(
    items: T[],
  ): T[] {
    return [...items].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name),
    );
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
}

/** Stands in for the `settings` collection. */
class InMemorySettingsRepository implements Pick<
  SettingsRepository,
  'findStoreSettings' | 'saveStoreSettings'
> {
  private stored: StoreSettingsRecord | null = null;

  clear(): void {
    this.stored = null;
  }

  findStoreSettings(): Promise<StoreSettingsRecord | null> {
    return Promise.resolve(this.stored ? structuredClone(this.stored) : null);
  }

  saveStoreSettings(values: StoreSettings): Promise<void> {
    this.stored = { ...this.stored, ...values, _id: 'store' };
    return Promise.resolve();
  }
}

const productRepository = new InMemoryProductRepository();
const shoppingCartRepository = new InMemoryShoppingCartRepository();
const settingsRepository = new InMemorySettingsRepository();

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
  StreetAddressRequired: true,
  StreetAddress: null,
  ZipPostalCodeEnabled: true,
  ZipPostalCodeRequired: true,
  ZipPostalCode: null,
  AreaEnabled: true,
  AreaRequired: true,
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
      .useValue(new InMemoryManufacturerRepository())
      .overrideProvider(ShoppingCartRepository)
      .useValue(shoppingCartRepository)
      .overrideProvider(getModelToken(District.name))
      .useValue({})
      .overrideProvider(getModelToken(City.name))
      .useValue({})
      .overrideProvider(DirectoryRepository)
      .useValue(new InMemoryDirectoryRepository())
      .overrideProvider(getModelToken(StoreSettingsRecord.name))
      .useValue({})
      .overrideProvider(SettingsRepository)
      .useValue(settingsRepository)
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
    shoppingCartRepository.clear();
    settingsRepository.clear();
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
        .set('Token', signToken(6039754))
        .expect(200);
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

    it('POST needs only an email and a password', async () => {
      const allNull = Object.fromEntries(
        Object.keys(blankCustomerInfo).map((key) => [key, null]),
      );

      const res = await register({
        ...allNull,
        Email: 'min@example.com',
        Password: JANE_PASSWORD,
      }).expect(200);
      expect(
        (res.body as { Data: { CustomerInfo: unknown } }).Data.CustomerInfo,
      ).toEqual({ ...blankCustomerInfo, Email: 'min@example.com' });
    });

    it('POST rejects a blank form', async () => {
      const res = await register({
        ...blankCustomerInfo,
        Email: '  ',
        Password: JANE_PASSWORD,
      }).expect(400);
      expectAppError(res.body, 'Validation failed', ['Data.Email is required']);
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
        Phone: null,
        Password: JANE_PASSWORD,
      });

      const res = await getInfo(samToken).expect(200);
      expect(res.body).toMatchObject({
        Data: { Email: 'sam@example.com', FirstName: 'Sam', Phone: null },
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
        { Data: { ...janeInfo, Password: 'x' } },
        'Data.property Password should not exist',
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
              Quantity: 3,
              OrderMinimumQuantity: 2,
              OrderMaximumQuantity: 100,
              Warnings: [],
            },
          ],
          SubTotal: 3380,
          FormattedSubTotal: 'tk 3,380.00',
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
      await settingsRepository.saveStoreSettings({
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
  });

  describe('client headers on a route that requires a customer', () => {
    it('returns 401 without a Token', async () => {
      const res = await request(http)
        .get('/api/v1/e2e-sample/me')
        .set('deviceId', DEVICE_ID)
        .expect(401);

      expect(res.body).toMatchObject({ success: false, statusCode: 401 });
    });

    it('exposes the customer and client info to the handler', async () => {
      const res = await request(http)
        .get('/api/v1/e2e-sample/me')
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
    it('returns 404 in the error envelope for unknown routes', async () => {
      const res = await request(http).get('/api/v1/unknown?q=1').expect(404);

      expect(res.body).toMatchObject({
        success: false,
        statusCode: 404,
        path: '/api/v1/unknown',
      });
    });

    it('serves routes only under the API prefix', async () => {
      await request(http).get('/health').expect(404);
    });

    it('returns 400 with validation messages for invalid bodies', async () => {
      const res = await request(http)
        .post('/api/v1/e2e-sample')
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
        .post('/api/v1/e2e-sample')
        .set('Content-Type', 'application/json')
        .send('{"name":')
        .expect(400);

      expect(res.body).toMatchObject({ success: false, statusCode: 400 });
    });

    it('returns 500 for unexpected errors', async () => {
      const res = await request(http)
        .get('/api/v1/e2e-sample/boom')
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

    it('serves Swagger UI with its assets', async () => {
      const page = await request(http).get('/api/docs').expect(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.text).toContain('Rs Stationers API Docs');

      await request(http).get('/api/docs/swagger-ui-bundle.js').expect(200);
      await request(http).get('/api/docs/swagger-ui-init.js').expect(200);
    });
  });
});
