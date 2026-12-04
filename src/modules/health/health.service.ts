import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { AppConfig } from '../../config/configuration.js';
import {
  DATABASE_STATUS_BY_READY_STATE,
  type DatabaseStatus,
} from '../../database/database.constants.js';
import type { HealthDataDto } from './dto/health-response.dto.js';

@Injectable()
export class HealthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * Reports application and database health.
   * @throws ServiceUnavailableException (503) when MongoDB is not reachable.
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

  /** Uses the connection state, then confirms reachability with a ping. */
  private async getDatabaseStatus(): Promise<DatabaseStatus> {
    const status =
      DATABASE_STATUS_BY_READY_STATE[this.connection.readyState] ??
      'disconnected';

    if (status !== 'connected' || !this.connection.db) {
      return status === 'connected' ? 'disconnected' : status;
    }

    try {
      await this.connection.db.command({ ping: 1 });
      return 'connected';
    } catch {
      return 'disconnected';
    }
  }
}
