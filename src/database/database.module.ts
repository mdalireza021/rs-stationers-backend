import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MongooseError, type Connection } from 'mongoose';
import type { AppConfig } from '../config/configuration.js';
import { redactCredentials } from '../common/utils/redact.util.js';
import {
  CONNECTION_RETRY_ATTEMPTS,
  CONNECTION_RETRY_DELAY_MS,
  MAX_POOL_SIZE,
  SERVER_SELECTION_TIMEOUT_MS,
} from './database.constants.js';

const logger = new Logger('MongoDB');

function attachConnectionLogging(connection: Connection): void {
  connection.on('connected', () =>
    logger.log(`Connected to database "${connection.name}"`),
  );
  connection.on('disconnected', () => logger.warn('Disconnected'));
  connection.on('reconnected', () => logger.log('Reconnected'));
  connection.on('error', (error: Error) =>
    logger.error(`Connection error: ${redactCredentials(error.message)}`),
  );
}

/**
 * Owns the single application-wide MongoDB connection. The connection is
 * created once when the Nest application boots; in a serverless runtime the
 * booted application (and therefore this connection pool) is reused across
 * warm invocations instead of reconnecting per request.
 */
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const app = config.get('app', { infer: true });
        return {
          uri: config.get('database.uri', { infer: true }),
          appName: app.name,
          serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
          maxPoolSize: MAX_POOL_SIZE,
          // Build indexes automatically only outside production; create them
          // deliberately (migration / release step) in production.
          autoIndex: !app.isProduction,
          retryAttempts: CONNECTION_RETRY_ATTEMPTS,
          retryDelay: CONNECTION_RETRY_DELAY_MS,
          onConnectionCreate: attachConnectionLogging,
          connectionErrorFactory: (error: MongooseError) =>
            new MongooseError(
              `Unable to connect to MongoDB: ${redactCredentials(error.message)}`,
            ),
        };
      },
    }),
  ],
})
export class DatabaseModule {}
