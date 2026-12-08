import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { AppConfig } from '../../config/configuration.js';

const digest = (value: string): Buffer =>
  createHash('sha256').update(value).digest();

/**
 * Lets only the scheduler call a job route: it must send
 * `Authorization: Bearer <CRON_SECRET>`, as Vercel Cron does. Without
 * CRON_SECRET every call is refused. The comparison takes the same time
 * whatever the secret sent.
 */
@Injectable()
export class CronSecretGuard implements CanActivate {
  private readonly logger = new Logger(CronSecretGuard.name);
  private readonly secret: Buffer | null;

  constructor(config: ConfigService<AppConfig, true>) {
    const secret = config.get('jobs.cronSecret', { infer: true });
    this.secret = secret ? digest(secret) : null;
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context
      .switchToHttp()
      .getRequest<Request>()
      .header('authorization');
    const sent = header?.match(/^Bearer (.+)$/)?.[1];

    if (!this.secret) {
      this.logger.warn('A job was called, but CRON_SECRET is not set');
    } else if (sent && timingSafeEqual(digest(sent), this.secret)) {
      return true;
    }
    throw new UnauthorizedException({
      message: 'Not allowed',
      errors: ['Send Authorization: Bearer <CRON_SECRET>'],
    });
  }
}
