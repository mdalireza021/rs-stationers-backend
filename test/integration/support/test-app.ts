import { sql } from 'drizzle-orm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../../src/app.module.js';
import { configureApp } from '../../../src/app.setup.js';
import { DATABASE } from '../../../src/database/database.constants.js';
import type { Database } from '../../../src/database/database.module.js';
import {
  productCombinations,
  products,
} from '../../../src/database/schema/catalog.js';
import { orders } from '../../../src/database/schema/order.js';
import type { Order } from '../../../src/modules/order/schemas/order.schema.js';
import { discounts } from '../../../src/database/schema/discount.js';
import type { Discount } from '../../../src/modules/discount/schemas/discount.schema.js';
import { cities, districts } from '../../../src/database/schema/directory.js';
import { attributeValueKey } from '../../../src/modules/catalog/attribute-key.js';
import type { Product } from '../../../src/modules/catalog/schemas/product.schema.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../../src/database/id-sequence.service.js';
import { CustomerRepository } from '../../../src/modules/customer/customer.repository.js';
import { BackgroundWork } from '../../../src/modules/email/background-work.js';
import {
  EmailSender,
  type OutgoingEmail,
} from '../../../src/modules/email/email-sender.js';
import {
  districtShippingMethods,
  shippingMethods,
} from '../../../src/database/schema/shipping.js';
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
    readonly db: Database,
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
    assertThrowawayDatabase();
    await app.init();
    const db = app.get<Database>(DATABASE, { strict: false });
    return new TestApp(app, app.getHttpServer(), db, emails, background);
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

  /** Empties every table, keeping the schema, and restarts the id sequences. */
  async clear(): Promise<void> {
    await this.background.settle();
    assertThrowawayDatabase();
    await this.db.execute(sql`
      do $$
      declare t text;
      begin
        for t in select format('%I.%I', schemaname, tablename) from pg_tables
          where schemaname in ('public', 'catalog')
        loop
          execute format('truncate table %s restart identity cascade', t);
        end loop;
      end $$;
    `);
    // Seeded by a migration, so every database has it.
    await this.db.execute(sql`
      insert into catalog.inventory_locations (key, name, is_default)
      values ('MAIN', 'Main store', true)
    `);
    this.emails.sent.length = 0;
    this.background.clear();
  }

  async close(): Promise<void> {
    await this.background.settle();
    // The file's database is dropped when the whole run ends (global setup).
    await this.app.close();
  }

  /** Stores products as they are, with their ids, and moves the id sequence past them. */
  async insertProducts(...items: Product[]): Promise<void> {
    for (const { combinations, ...product } of items) {
      await this.db.insert(products).values(product);
      if (combinations.length > 0) {
        await this.db.insert(productCombinations).values(
          combinations.map((combination, position) => ({
            ...combination,
            productId: product.productId,
            position,
            attributesKey:
              combination.attributesKey ||
              attributeValueKey(combination.attributes),
          })),
        );
      }
    }
    await this.app
      .get(IdSequenceService)
      .ensureAtLeast(
        ID_SEQUENCES.PRODUCT,
        Math.max(...items.map((item) => item.productId)),
      );
  }

  /** Stores orders as they are, with their ids and times. */
  async insertOrders(...items: Order[]): Promise<void> {
    await this.db.insert(orders).values(items);
    await this.app
      .get(IdSequenceService)
      .ensureAtLeast(
        ID_SEQUENCES.ORDER,
        Math.max(...items.map((item) => item.orderId)),
      );
  }

  /** Stores a discount as it is, with its id, and moves the id sequence past it. */
  async insertDiscount(discount: Discount): Promise<void> {
    await this.db.insert(discounts).values(discount);
    await this.app
      .get(IdSequenceService)
      .ensureAtLeast(ID_SEQUENCES.DISCOUNT, discount.discountId);
  }

  /** Dhaka and Mirpur, and standard delivery at tk 60. */
  async seedStore(): Promise<void> {
    await this.db.insert(districts).values(
      SEED_DISTRICTS.filter((d) => d.districtId === DHAKA).map((d) => ({
        ...d,
        published: true,
        displayOrder: 0,
      })),
    );
    await this.db.insert(cities).values(
      SEED_CITIES.filter((c) => c.cityId === MIRPUR).map((c) => ({
        ...c,
        published: true,
        displayOrder: 0,
      })),
    );
    const ids = this.app.get(IdSequenceService);
    await ids.ensureAtLeast(ID_SEQUENCES.DISTRICT, DHAKA);
    await ids.ensureAtLeast(ID_SEQUENCES.CITY, MIRPUR);

    await this.db.insert(shippingMethods).values({
      shippingMethodId: 1,
      name: 'Standard delivery',
      charge: 60,
    });
    await this.db
      .insert(districtShippingMethods)
      .values({ districtId: DHAKA, shippingMethodId: 1 });
    await ids.ensureAtLeast(ID_SEQUENCES.SHIPPING_METHOD, 1);
  }

  call(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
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
          FullName: `Test Customer ${n}`,
          Phone: `+88017${String(n).padStart(8, '0')}`,
          DistrictId: DHAKA,
          AreaId: MIRPUR,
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

  /** A shipping quote for the customer's address, or null if refused. */
  async quote(token: string, addressId: unknown = 1): Promise<string | null> {
    const res = await this.call('post', '/checkout/shipping-quote', {
      token,
    }).send({ Data: { ShippingAddressId: addressId } });
    const body = res.body as { Data: { ShippingQuote?: string } | null };
    return body.Data?.ShippingQuote ?? null;
  }

  /**
   * Places the cart's order with cash on delivery to the first address, with
   * a quote taken just before; `change` replaces or adds form fields.
   */
  confirm(
    token: string,
    idempotencyKey: string,
    change: Record<string, unknown> = {},
  ): Promise<request.Response> & {
    expect(check: (res: request.Response) => void): Promise<request.Response>;
  } {
    const sent = this.sendConfirmation(token, idempotencyKey, change);
    return Object.assign(sent, {
      async expect(check: (res: request.Response) => void) {
        const res = await sent;
        check(res);
        return res;
      },
    });
  }

  private async sendConfirmation(
    token: string,
    idempotencyKey: string,
    change: Record<string, unknown>,
  ): Promise<request.Response> {
    const form = {
      ShippingAddressId: 1,
      PaymentMethod: 'Payments.CashOnDelivery',
      ...change,
    };
    const ShippingQuote =
      'ShippingQuote' in change
        ? change.ShippingQuote
        : await this.quote(token, form.ShippingAddressId);
    return this.call('post', '/checkout/confirm', { token })
      .set('Idempotency-Key', idempotencyKey)
      .send({ Data: { ...form, ShippingQuote } });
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
