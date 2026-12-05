import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../../src/app.module.js';
import { configureApp } from '../../../src/app.setup.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../../src/database/id-sequence.service.js';
import { CustomerRepository } from '../../../src/modules/customer/customer.repository.js';
import { City } from '../../../src/modules/directory/schemas/city.schema.js';
import { District } from '../../../src/modules/directory/schemas/district.schema.js';
import { BackgroundWork } from '../../../src/modules/email/background-work.js';
import {
  EmailSender,
  type OutgoingEmail,
} from '../../../src/modules/email/email-sender.js';
import { ShippingMethodRepository } from '../../../src/modules/shipping/shipping-method.repository.js';
import { ShippingRateRepository } from '../../../src/modules/shipping/shipping-rate.repository.js';
import {
  SEED_CITIES,
  SEED_DISTRICTS,
} from '../../../src/scripts/data/bangladesh-directory.js';
import { TestBackgroundWork } from '../../fixtures/background-work.fixtures.js';
import { assertThrowawayDatabase } from './test-database.js';

export const DEVICE_ID = 'integration-device-0001';
export const PASSWORD = 'secret123';

export const DHAKA = SEED_DISTRICTS.find((d) => d.name === 'Dhaka')!.districtId;
export const MIRPUR = SEED_CITIES.find(
  (c) => c.districtId === DHAKA && c.name === 'Mirpur',
)!.cityId;

/** Records emails instead of sending them. */
export class RecordingEmailSender extends EmailSender {
  readonly sent: OutgoingEmail[] = [];

  send(email: OutgoingEmail): Promise<void> {
    this.sent.push(email);
    return Promise.resolve();
  }
}

export interface Body {
  Data: Record<string, unknown> | null;
  Message: string | null;
  ErrorList: (string | null)[] | null;
}

/**
 * The real application against this file's throwaway database. Only the SMTP
 * sender is replaced, and the work requests leave for after their response
 * starts at once, as in production, but can be waited for (`settle`);
 * everything else, transactions included, is real.
 */
export class TestApp {
  private constructor(
    readonly app: NestExpressApplication,
    readonly http: App,
    readonly connection: Connection,
    readonly emails: RecordingEmailSender,
    readonly background: TestBackgroundWork,
  ) {}

  static async start(): Promise<TestApp> {
    const emails = new RecordingEmailSender();
    const background = new TestBackgroundWork('immediate');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailSender)
      .useValue(emails)
      .overrideProvider(BackgroundWork)
      .useValue(background)
      .compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureApp(app);
    app.useLogger(false);
    const connection = app.get<Connection>(getConnectionToken());
    assertThrowawayDatabase(connection);
    await app.init();
    // Unique indexes must exist before the tests race for them.
    await Promise.all(
      connection.modelNames().map((name) => connection.model(name).init()),
    );
    return new TestApp(
      app,
      app.getHttpServer(),
      connection,
      emails,
      background,
    );
  }

  model<T>(name: string): Model<T> {
    return this.app.get<Model<T>>(getModelToken(name), { strict: false });
  }

  /**
   * Waits for the work requests left for after their response, such as
   * sending emails. Throws if any of it failed.
   */
  async settle(): Promise<void> {
    await this.background.settle();
    const [failure] = this.background.failures;
    if (failure) {
      throw new Error(`${failure.name} failed`, { cause: failure.error });
    }
  }

  /** Empties every collection, keeping the indexes. */
  async clear(): Promise<void> {
    await this.background.settle();
    const collections = await this.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
    this.emails.sent.length = 0;
    this.background.clear();
  }

  async close(): Promise<void> {
    await this.background.settle();
    assertThrowawayDatabase(this.connection);
    await this.connection.dropDatabase();
    await this.app.close();
  }

  /** Dhaka and Mirpur, and standard delivery at tk 60. */
  async seedStore(): Promise<void> {
    const directory = (name: string) => this.model<object>(name);
    await directory(District.name).insertMany(
      SEED_DISTRICTS.filter((d) => d.districtId === DHAKA).map((d) => ({
        ...d,
        published: true,
        displayOrder: 0,
      })),
    );
    await directory(City.name).insertMany(
      SEED_CITIES.filter((c) => c.cityId === MIRPUR).map((c) => ({
        ...c,
        published: true,
        displayOrder: 0,
      })),
    );
    const ids = this.app.get(IdSequenceService);
    await ids.ensureAtLeast(ID_SEQUENCES.DISTRICT, DHAKA);
    await ids.ensureAtLeast(ID_SEQUENCES.CITY, MIRPUR);

    const { shippingMethodId } = await this.app
      .get(ShippingMethodRepository)
      .create({
        name: 'Standard delivery',
        description: null,
        displayOrder: 0,
        active: true,
      });
    await this.app.get(ShippingRateRepository).create({
      shippingMethodId,
      districtId: null,
      cityId: null,
      rate: 60,
    });
  }

  call(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    { token, deviceId = DEVICE_ID }: { token?: string; deviceId?: string } = {},
  ): request.Test {
    const req = request(this.http)
      [method](`/api/v1${path}`)
      .set('deviceId', deviceId);
    return token ? req.set('Token', token) : req;
  }

  /** Registers a customer with an address in Mirpur, returning their token. */
  async customer(n: number, deviceId = DEVICE_ID): Promise<string> {
    const email = `customer${n}@example.com`;
    // The app fills in the form the store hands out, as the app does.
    const form = await this.call('get', '/customer/register', {
      deviceId,
    }).expect(ok);
    const res = await this.call('post', '/customer/register', { deviceId })
      .send({
        Data: {
          ...(form.body as { Data: object }).Data,
          Email: email,
          Password: PASSWORD,
          FirstName: 'Test',
          LastName: `Customer ${n}`,
          Phone: `+88017${String(n).padStart(8, '0')}`,
          StreetAddress: 'House 12, Road 5',
          ZipPostalCode: '1216',
          Area: 'Mirpur 10',
        },
      })
      .expect(ok);
    const token = (res.body as { Data: { Token: string } }).Data.Token;
    await this.call('post', '/customer/addresses', { token })
      .send({
        Data: {
          FirstName: 'Test',
          LastName: `Customer ${n}`,
          Phone: `+88017${String(n).padStart(8, '0')}`,
          DistrictId: DHAKA,
          CityId: MIRPUR,
          Area: 'Mirpur 10',
          StreetAddress: 'House 12, Road 5',
          ZipPostalCode: '1216',
        },
      })
      .expect(ok);
    return token;
  }

  /** Customer `n`, made an administrator. */
  async admin(n: number): Promise<string> {
    const token = await this.customer(n);
    await this.app
      .get(CustomerRepository)
      .addRole(`customer${n}@example.com`, 'Administrators');
    return token;
  }

  addToCart(
    token: string | undefined,
    productId: number,
    quantity: number,
    deviceId = DEVICE_ID,
  ): request.Test {
    return this.call('post', '/shoppingcart/items', { token, deviceId }).send({
      Data: { ProductId: productId, Quantity: quantity, Attributes: [] },
    });
  }

  /**
   * Places the cart's order with cash on delivery to the first address;
   * `change` replaces or adds form fields.
   */
  confirm(
    token: string,
    idempotencyKey: string,
    change: Record<string, unknown> = {},
  ): request.Test {
    return this.call('post', '/checkout/confirm', { token })
      .set('Idempotency-Key', idempotencyKey)
      .send({
        Data: {
          ShippingAddressId: 1,
          ShippingMethodId: 1,
          PaymentMethod: 'Payments.CashOnDelivery',
          ...change,
        },
      });
  }

  /** The login form as the app sends it, filled in with email and password. */
  login(email: string, password: string, deviceId = DEVICE_ID): request.Test {
    return this.call('post', '/customer/login', { deviceId }).send({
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
  }

  /** The quantities in the cart, by product id. */
  async cartQuantities(token?: string): Promise<Record<number, number>> {
    const res = await this.call('get', '/shoppingcart', { token }).expect(ok);
    const items = (
      res.body as { Data: { Items: { ProductId: number; Quantity: number }[] } }
    ).Data.Items;
    return Object.fromEntries(items.map((i) => [i.ProductId, i.Quantity]));
  }
}

/**
 * For `.expect(ok)`: a 200, or an error that shows the body, which
 * `.expect(200)` leaves out.
 */
export function ok(res: request.Response): void {
  if (res.status !== 200) {
    throw new Error(
      `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`,
    );
  }
}

/** Status codes of settled requests, sorted, e.g. [200, 200, 400]. */
export async function statuses(
  requests: PromiseLike<request.Response>[],
): Promise<number[]> {
  const responses = await Promise.all(requests);
  return responses.map((r) => r.status).sort((a, b) => a - b);
}
