import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import type { AppConfig } from '../../config/configuration.js';
import {
  DATABASE,
  type DatabaseStatus,
} from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import type { HealthDataDto } from './dto/health-response.dto.js';

/** How long the database may take to answer `select 1`. */
export const HEALTH_CHECK_TIMEOUT_MS = 3_000;

@Injectable()
export class HealthService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * Reports application and database health.
   * @throws ServiceUnavailableException (503) when PostgreSQL is not reachable.
   */
  async check(): Promise<HealthDataDto> {
    const app = this.config.get('app', { infer: true });
    const database = await this.getDatabaseStatus();

    if (database !== 'connected') {
      throw new ServiceUnavailableException({
        message: `${app.name} API is unhealthy`,
        errors: [`Database is ${database}`],
      });
    }

    return {
      application: app.name,
      environment: app.env,
      database,
    };
  }

  /** Confirms the database answers a trivial query in time. */
  private async getDatabaseStatus(): Promise<DatabaseStatus> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.db.execute(sql`select 1`),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Health check timed out')),
            HEALTH_CHECK_TIMEOUT_MS,
          );
        }),
      ]);
      return 'connected';
    } catch {
      return 'disconnected';
    } finally {
      clearTimeout(timer);
    }
  }
}
