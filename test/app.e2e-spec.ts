import { Body, Controller, Get, Global, Module, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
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
  me(
    @CurrentUser() customer: AuthenticatedCustomer,
    @Client() client: ClientInfo,
  ): { customer: AuthenticatedCustomer; client: ClientInfo } {
    return { customer, client };
  }
}

@Module({ controllers: [SampleController] })
class SampleModule {}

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

      expect(res.body).toMatchObject({
        success: false,
        statusCode: 400,
        message: 'Invalid request headers',
        errors: ['deviceId header is required'],
      });
    });

    it('returns 401 for an invalid or expired Token', async () => {
      for (const token of ['not-a-jwt', signToken(1, -60)]) {
        const res = await request(http)
          .get('/api/v1/home/applandingsettings')
          .set('deviceId', DEVICE_ID)
          .set('Token', token)
          .expect(401);

        expect(res.body).toMatchObject({
          success: false,
          statusCode: 401,
          message: 'Invalid or expired token',
        });
      }
    });
  });

  describe('/api/v1/customer/login', () => {
    const loginBody = {
      Data: {
        Phone: null,
        Otp: null,
        ChoosenEmail: null,
        Email: 'test@gmail.com',
        PhoneEnabled: false,
        Password: '123456',
        RememberMe: false,
      },
    };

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

    it('GET returns 400 without a deviceId header', async () => {
      await request(http).get('/api/v1/customer/login').expect(400);
    });

    it('POST is public, returns 200 and the customer info and token', async () => {
      const res = await request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send(loginBody)
        .expect(200);

      const body = res.body as Record<string, unknown>;
      expect(Object.keys(body)).toEqual(['Data', 'Message', 'ErrorList']);
      expect(body).toMatchObject({
        Message: '',
        ErrorList: [''],
        Data: {
          CustomerInfo: {
            Email: '',
            DistrictId: 0,
            AvailableDistrict: [{ Group: null, Text: 'Dhaka', Value: '0' }],
            AvailableCitys: [{ Group: null, Text: 'Mirpur', Value: '0' }],
          },
          Token: expect.any(String) as unknown,
        },
      });
    });

    it('POST accepts null for every form property', async () => {
      const allNull = Object.fromEntries(
        Object.keys(loginBody.Data).map((key) => [key, null]),
      );

      await request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send({ Data: allNull })
        .expect(200);
    });

    it.each([
      ['without Data', {}, 'Data must be an object'],
      [
        'with a missing property',
        { Data: { ...loginBody.Data, Password: undefined } },
        'Data.Password must be a string',
      ],
      [
        'with a wrong type',
        { Data: { ...loginBody.Data, RememberMe: 'yes' } },
        'Data.RememberMe must be a boolean value',
      ],
      [
        'with an unknown property',
        { Data: { ...loginBody.Data, IsAdmin: true } },
        'Data.property IsAdmin should not exist',
      ],
    ])('POST returns 400 %s', async (_case, body, error) => {
      const res = await request(http)
        .post('/api/v1/customer/login')
        .set('deviceId', DEVICE_ID)
        .send(body)
        .expect(400);

      expect((res.body as { errors?: string[] }).errors).toContain(error);
    });
  });

  describe('GET /api/v1/customer/logout', () => {
    it('returns exactly the Message/ErrorList envelope for a signed-in customer', async () => {
      const res = await request(http)
        .get('/api/v1/customer/logout')
        .set('deviceId', DEVICE_ID)
        .set('Token', signToken(6039754))
        .expect(200);

      expect(res.body).toStrictEqual({ Message: '', ErrorList: [''] });
    });

    it('returns 401 without a valid Token', async () => {
      for (const token of [undefined, 'not-a-jwt', signToken(1, -60)]) {
        const req = request(http)
          .get('/api/v1/customer/logout')
          .set('deviceId', DEVICE_ID);
        if (token) req.set('Token', token);

        const res = await req.expect(401);
        expect(res.body).toMatchObject({ success: false, statusCode: 401 });
      }
    });

    it('returns 400 without a deviceId header', async () => {
      await request(http)
        .get('/api/v1/customer/logout')
        .set('Token', signToken(6039754))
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
        customer: { customerId: 6039754 },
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

    it('documents the customer logout response', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const document = res.body as OpenAPIObject;

      expect(document.paths['/api/v1/customer/logout'].get).toMatchObject({
        summary: 'Customer Logout',
        tags: ['Customer'],
        security: [{ deviceId: [], token: [] }],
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

    it('serves Swagger UI with its assets', async () => {
      const page = await request(http).get('/api/docs').expect(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.text).toContain('Rs Stationers API Docs');

      await request(http).get('/api/docs/swagger-ui-bundle.js').expect(200);
      await request(http).get('/api/docs/swagger-ui-init.js').expect(200);
    });
  });
});
