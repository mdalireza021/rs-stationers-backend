import {
  Environment,
  swaggerEnabled,
  validateEnvironment,
} from './validation.schema.js';

export interface AppConfig {
  app: {
    name: string;
    env: Environment;
    isProduction: boolean;
    port: number;
    apiPrefix: string;
    apiVersion: number;
    corsOrigins: string[];
    /** Proxies trusted for the client address (`trust proxy`). */
    trustProxyHops: number;
    /** Vercel's VERCEL_ENV; null when not on Vercel. */
    vercelEnv: string | null;
  };
  database: {
    url: string;
  };
  auth: {
    jwtSecret: string;
  };
  swagger: {
    enabled: boolean;
    path: string;
  };
  store: {
    /** Website base URL without a trailing slash, or null when not set. */
    websiteUrl: string | null;
  };
  rateLimit: {
    enabled: boolean;
  };
  email: {
    /** Null when SMTP_HOST is unset: email is off. */
    smtp: SmtpConfig | null;
    /** The sender, set whenever `smtp` is. */
    from: string | null;
    /** Where new-order notifications go; null for none. */
    storeOwnerEmail: string | null;
  };
  jobs: {
    /** Null when CRON_SECRET is unset: job routes refuse every call. */
    cronSecret: string | null;
  };
  security: {
    /** Null when CREDENTIALS_ENCRYPTION_KEY is unset: none can be stored. */
    credentialsEncryptionKey: string | null;
  };
  pictures: {
    /** Null when CLOUDINARY_URL is unset: uploads are off. */
    cloudinary: CloudinaryConfig | null;
  };
  system: SystemConfig;
}

/** Each integration is null until all of its variables are set. */
export interface SystemConfig {
  enabled: boolean;
  neon: { apiKey: string; projectId: string; devBranchId: string } | null;
  github: { token: string; repo: string; ref: string } | null;
  storage: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
  } | null;
  workerSecret: string | null;
  callbackBaseUrl: string | null;
  retentionDays: number;
  vercel: {
    deployHookUrl: string | null;
    devBranch: string;
    apiToken: string | null;
    projectId: string | null;
    teamId: string | null;
    healthUrl: string | null;
    cooldownSeconds: number;
  };
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  password: string | null;
}

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

const trimSlashes = (value: string): string => value.replace(/^\/+|\/+$/g, '');

/** Reads `cloudinary://<api key>:<api secret>@<cloud name>`. */
export function parseCloudinaryUrl(
  url: string,
  folder: string,
): CloudinaryConfig {
  const parsed = new URL(url);
  return {
    cloudName: parsed.hostname,
    apiKey: decodeURIComponent(parsed.username),
    apiSecret: decodeURIComponent(parsed.password),
    folder,
  };
}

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
      trustProxyHops: env.TRUST_PROXY_HOPS,
      vercelEnv: env.VERCEL_ENV ?? null,
    },
    database: {
      url: env.DATABASE_URL,
    },
    auth: {
      jwtSecret: env.JWT_SECRET,
    },
    swagger: {
      enabled: swaggerEnabled(env),
      path: trimSlashes(env.SWAGGER_PATH),
    },
    store: {
      websiteUrl: env.WEBSITE_URL ? env.WEBSITE_URL.replace(/\/+$/, '') : null,
    },
    rateLimit: {
      enabled: env.RATE_LIMIT_ENABLED,
    },
    email: {
      smtp: env.SMTP_HOST
        ? {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            user: env.SMTP_USER ?? null,
            password: env.SMTP_PASSWORD ?? null,
          }
        : null,
      from: env.SMTP_HOST ? (env.EMAIL_FROM ?? null) : null,
      storeOwnerEmail: env.STORE_OWNER_EMAIL ?? null,
    },
    jobs: {
      cronSecret: env.CRON_SECRET ?? null,
    },
    security: {
      credentialsEncryptionKey: env.CREDENTIALS_ENCRYPTION_KEY ?? null,
    },
    pictures: {
      cloudinary: env.CLOUDINARY_URL
        ? parseCloudinaryUrl(env.CLOUDINARY_URL, env.CLOUDINARY_FOLDER)
        : null,
    },
    system: {
      enabled: env.SYSTEM_MANAGEMENT_ENABLED ?? false,
      neon:
        env.NEON_API_KEY && env.NEON_PROJECT_ID && env.NEON_DEV_BRANCH_ID
          ? {
              apiKey: env.NEON_API_KEY,
              projectId: env.NEON_PROJECT_ID,
              devBranchId: env.NEON_DEV_BRANCH_ID,
            }
          : null,
      github:
        env.GITHUB_TOKEN && env.GITHUB_REPO && env.GITHUB_REF
          ? {
              token: env.GITHUB_TOKEN,
              repo: env.GITHUB_REPO,
              ref: env.GITHUB_REF,
            }
          : null,
      storage:
        env.S3_ENDPOINT &&
        env.S3_REGION &&
        env.S3_BUCKET &&
        env.S3_ACCESS_KEY_ID &&
        env.S3_SECRET_ACCESS_KEY
          ? {
              endpoint: env.S3_ENDPOINT.replace(/\/+$/, ''),
              region: env.S3_REGION,
              bucket: env.S3_BUCKET,
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : null,
      workerSecret: env.SYSTEM_WORKER_SECRET ?? null,
      callbackBaseUrl: env.SYSTEM_CALLBACK_BASE_URL
        ? env.SYSTEM_CALLBACK_BASE_URL.replace(/\/+$/, '')
        : null,
      retentionDays: env.BACKUP_RETENTION_DAYS,
      vercel: {
        deployHookUrl: env.VERCEL_DEPLOY_HOOK_URL ?? null,
        devBranch: env.VERCEL_DEV_BRANCH ?? 'dev',
        apiToken: env.VERCEL_API_TOKEN ?? null,
        projectId: env.VERCEL_PROJECT_ID ?? null,
        teamId: env.VERCEL_TEAM_ID ?? null,
        healthUrl: env.APP_HEALTH_URL ?? null,
        cooldownSeconds: env.REDEPLOY_COOLDOWN_SECONDS,
      },
    },
  };
}
