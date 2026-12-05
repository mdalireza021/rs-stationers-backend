import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mongoose from 'mongoose';
import type { AppConfig } from '../../config/configuration.js';
import { CartStateRepository } from '../discount/cart-state.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { DatabaseInfoReader } from './database-info.reader.js';
import type {
  DeletedGuestCartsDto,
  SystemInfoDto,
} from './dto/admin-maintenance.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** `2026-12-05 18:30:00` in Dhaka time. */
const DHAKA_TIME = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Store maintenance, as nopCommerce's: clean-ups and system information. */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly cartStates: CartStateRepository,
    private readonly database: DatabaseInfoReader,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * Deletes guests' cart or wishlist lines (or both) not changed for
   * `olderThanDays`, and with carts the coupon codes guests applied. Guest
   * lists expire by themselves after 30 days; this frees the space sooner.
   * Customers' lists are never touched.
   */
  async deleteGuestCarts(
    olderThanDays: number,
    type?: ShoppingCartType,
    now: Date = new Date(),
  ): Promise<DeletedGuestCartsDto> {
    const before = new Date(now.getTime() - olderThanDays * DAY_MS);
    const deletedLines = await this.carts.deleteGuestLinesBefore(before, type);
    const deletedCartStates =
      type === ShoppingCartType.Wishlist
        ? 0
        : await this.cartStates.deleteGuestStatesBefore(before);
    return { deletedLines, deletedCartStates };
  }

  /**
   * What the app runs on. Only versions, counts and which features are set
   * up: never an address, a secret or a credential.
   */
  async systemInfo(now: Date = new Date()): Promise<SystemInfoDto> {
    const app = this.config.get('app', { infer: true });
    const email = this.config.get('email', { infer: true });
    const memory = process.memoryUsage();
    return {
      application: app.name,
      environment: app.env,
      vercelEnv: app.vercelEnv,
      region: process.env.VERCEL_REGION || null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || null,
      nodeVersion: process.version,
      mongooseVersion: mongoose.version,
      platform: `${process.platform} ${process.arch}`,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: Math.round(memory.rss / (1024 * 1024)),
      serverTimeUtc: now,
      serverTimeDhaka: DHAKA_TIME.format(now),
      database: await this.database.read(),
      features: {
        email: email.smtp !== null,
        websiteUrl:
          this.config.get('store', { infer: true }).websiteUrl !== null,
        storeOwnerEmail: email.storeOwnerEmail !== null,
        cronJobs: this.config.get('jobs', { infer: true }).cronSecret !== null,
        pictureUploads:
          this.config.get('pictures', { infer: true }).cloudinary !== null,
        swagger: this.config.get('swagger', { infer: true }).enabled,
        rateLimit: this.config.get('rateLimit', { infer: true }).enabled,
      },
    };
  }
}
