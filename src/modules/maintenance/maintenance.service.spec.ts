import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { CartStateRepository } from '../discount/cart-state.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { DatabaseInfoReader } from './database-info.reader.js';
import { MaintenanceService } from './maintenance.service.js';

const now = new Date('2026-12-05T12:30:00Z');
const SECRETS = {
  uri: 'mongodb+srv://admin:db-password@cluster.example.net/store',
  jwt: 'jwt-secret-that-is-at-least-32-bytes-long',
  smtpPassword: 'smtp-password',
  cron: 'cron-secret-of-32-characters-long',
  cloudinarySecret: 'cloudinary-api-secret',
};
const config: Record<string, unknown> = {
  app: { name: 'Rs Stationers', env: 'production', vercelEnv: 'production' },
  database: { uri: SECRETS.uri },
  auth: { jwtSecret: SECRETS.jwt },
  store: { websiteUrl: 'https://rs.example' },
  email: {
    smtp: {
      host: 'smtp.example.net',
      port: 587,
      secure: false,
      user: 'mailer',
      password: SECRETS.smtpPassword,
    },
    from: 'shop@example.net',
    storeOwnerEmail: null,
  },
  jobs: { cronSecret: SECRETS.cron },
  pictures: {
    cloudinary: {
      cloudName: 'rs',
      apiKey: 'key',
      apiSecret: SECRETS.cloudinarySecret,
      folder: 'rs',
    },
  },
  swagger: { enabled: false, path: 'api/docs' },
  rateLimit: { enabled: true },
};

describe('MaintenanceService', () => {
  let service: MaintenanceService;
  const carts = { deleteGuestLinesBefore: vi.fn() };
  const cartStates = { deleteGuestStatesBefore: vi.fn() };
  const database = { read: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    carts.deleteGuestLinesBefore.mockResolvedValue(4);
    cartStates.deleteGuestStatesBefore.mockResolvedValue(2);
    database.read.mockResolvedValue({
      mongoVersion: '8.0.4',
      replicaSet: true,
      collections: [{ name: 'orders', documents: 10 }],
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        MaintenanceService,
        { provide: ShoppingCartRepository, useValue: carts },
        { provide: CartStateRepository, useValue: cartStates },
        { provide: DatabaseInfoReader, useValue: database },
        {
          provide: ConfigService,
          useValue: { get: (key: string) => config[key] },
        },
      ],
    }).compile();
    service = moduleRef.get(MaintenanceService);
  });

  it("deletes guests' lines and coupon codes untouched since the cut-off", async () => {
    await expect(service.deleteGuestCarts(7, undefined, now)).resolves.toEqual({
      deletedLines: 4,
      deletedCartStates: 2,
    });
    const cutOff = new Date('2026-11-28T12:30:00Z');
    expect(carts.deleteGuestLinesBefore).toHaveBeenCalledWith(
      cutOff,
      undefined,
    );
    expect(cartStates.deleteGuestStatesBefore).toHaveBeenCalledWith(cutOff);
  });

  it('keeps coupon codes when only wishlists go', async () => {
    await expect(
      service.deleteGuestCarts(7, ShoppingCartType.Wishlist, now),
    ).resolves.toEqual({ deletedLines: 4, deletedCartStates: 0 });
    expect(cartStates.deleteGuestStatesBefore).not.toHaveBeenCalled();
  });

  it('describes the system without any address, secret or credential', async () => {
    const info = await service.systemInfo(now);

    expect(info).toMatchObject({
      application: 'Rs Stationers',
      environment: 'production',
      serverTimeUtc: now,
      serverTimeDhaka: '2026-12-05 18:30:00',
      database: { mongoVersion: '8.0.4', replicaSet: true },
      features: {
        email: true,
        websiteUrl: true,
        storeOwnerEmail: false,
        cronJobs: true,
        pictureUploads: true,
        swagger: false,
        rateLimit: true,
      },
    });
    const text = JSON.stringify(info);
    for (const secret of [
      ...Object.values(SECRETS),
      'smtp.example.net',
      'mailer',
      'cluster.example.net',
      'https://rs.example',
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});
