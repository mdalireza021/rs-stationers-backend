import type { IncomingMessage, ServerResponse } from 'node:http';
import { ConsoleLogger, Logger, type LogLevel } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as helmetModule from 'helmet';
import { requestLogger } from './common/middleware/request-logger.middleware.js';
import type { AppConfig } from './config/configuration.js';
import { SWAGGER_UI_CDN_ORIGIN, setupSwagger } from './config/swagger.setup.js';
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

type HelmetFactory = (
  options?: Record<string, unknown>,
) => (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

/**
 * helmet only declares a default export, and how that reads depends on how the
 * types are resolved: the local build sees the function, while Vercel's
 * type-check (CommonJS resolution) sees the whole module, whose own `default`
 * is the function. Following `default` until a function turns up works for
 * both, and for helmet's ES and CommonJS builds at run time.
 */
function helmetMiddleware(
  options?: Record<string, unknown>,
): ReturnType<HelmetFactory> {
  let candidate: unknown = helmetModule;
  while (
    typeof candidate === 'object' &&
    candidate !== null &&
    'default' in candidate
  ) {
    candidate = candidate.default;
  }
  if (typeof candidate !== 'function') {
    throw new Error('helmet did not export a function');
  }
  return (candidate as HelmetFactory)(options);
}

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
  // Swagger UI loads its scripts from a CDN (see swagger.setup.ts).
  app.use(
    helmetMiddleware(
      swaggerConfig.enabled
        ? {
            contentSecurityPolicy: {
              directives: { 'script-src': ["'self'", SWAGGER_UI_CDN_ORIGIN] },
            },
          }
        : undefined,
    ),
  );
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
