import { Environment, validateEnvironment } from './validation.schema.js';

export interface AppConfig {
  app: {
    name: string;
    env: Environment;
    isProduction: boolean;
    port: number;
    apiPrefix: string;
    apiVersion: number;
    corsOrigins: string[];
  };
  database: {
    uri: string;
  };
  auth: {
    jwtSecret: string;
  };
  swagger: {
    enabled: boolean;
    path: string;
  };
}

const trimSlashes = (value: string): string => value.replace(/^\/+|\/+$/g, '');

const parseList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

/**
 * Builds the typed application configuration. `@nestjs/config` runs this after
 * `validateEnvironment` has accepted `process.env`; converting through the same
 * schema keeps parsing rules in a single place.
 */
export default function configuration(): AppConfig {
  const env = validateEnvironment(process.env);

  return {
    app: {
      name: env.APP_NAME,
      env: env.NODE_ENV,
      isProduction: env.NODE_ENV === Environment.Production,
      port: env.PORT,
      apiPrefix: trimSlashes(env.API_PREFIX),
      apiVersion: env.API_VERSION,
      corsOrigins: parseList(env.CORS_ORIGINS),
    },
    database: {
      uri: env.MONGODB_URI,
    },
    auth: {
      jwtSecret: env.JWT_SECRET,
    },
    swagger: {
      enabled: env.SWAGGER_ENABLED,
      path: trimSlashes(env.SWAGGER_PATH),
    },
  };
}
