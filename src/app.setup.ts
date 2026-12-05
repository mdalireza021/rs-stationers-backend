import { ConsoleLogger, Logger, type LogLevel } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { requestLogger } from './common/middleware/request-logger.middleware.js';
import type { AppConfig } from './config/configuration.js';
import { setupSwagger } from './config/swagger.setup.js';
import {
  corsOriginsWarning,
  jwtSecretWarning,
} from './config/validation.schema.js';

const PRODUCTION_LOG_LEVELS: LogLevel[] = ['log', 'warn', 'error', 'fatal'];
const DEVELOPMENT_LOG_LEVELS: LogLevel[] = [
  ...PRODUCTION_LOG_LEVELS,
  'debug',
  'verbose',
];

/**
 * Applies HTTP-level configuration shared by the real server (main.ts) and the
 * e2e tests. Global pipes, filters and interceptors are registered as
 * providers in AppModule instead, so they participate in dependency injection.
 */
export function configureApp(app: NestExpressApplication): AppConfig['app'] {
  const config: ConfigService<AppConfig, true> = app.get(ConfigService);
  const appConfig = config.get('app', { infer: true });
  const swaggerConfig = config.get('swagger', { infer: true });

  app.useLogger(
    new ConsoleLogger({
      // One JSON object per line in production, for log collectors.
      json: appConfig.isProduction,
      logLevels: appConfig.isProduction
        ? PRODUCTION_LOG_LEVELS
        : DEVELOPMENT_LOG_LEVELS,
    }),
  );

  const warnings = [
    jwtSecretWarning(config.get('auth', { infer: true }).jwtSecret),
    corsOriginsWarning(appConfig.isProduction, appConfig.corsOrigins),
  ];
  for (const warning of warnings) {
    if (warning) Logger.warn(warning, 'Configuration');
  }

  // Hops of X-Forwarded-For to trust, for a correct req.ip (TRUST_PROXY_HOPS).
  app.set('trust proxy', appConfig.trustProxyHops);
  app.use(helmet());
  app.enableCors({
    origin: appConfig.corsOrigins,
    credentials: true,
  });
  app.use(requestLogger);
  app.setGlobalPrefix(appConfig.apiPrefix);
  app.enableShutdownHooks();

  if (swaggerConfig.enabled) {
    setupSwagger(app, swaggerConfig.path);
  }

  return appConfig;
}
