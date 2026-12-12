import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

const emptyToUndefined = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return value;
};

/** A boolean, or undefined for a blank value so its default applies. */
const toOptionalBoolean = ({ value }: { value: unknown }): unknown =>
  toBoolean({ value: emptyToUndefined({ value }) });

/** What Vercel sets `VERCEL_ENV` to in a production deployment. */
export const VERCEL_PRODUCTION = 'production';

/**
 * Schema for the process environment. Defaults apply when a variable is unset;
 * DATABASE_URL and JWT_SECRET are required.
 */
export class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  @Matches(/^\/?[A-Za-z0-9\-_/]+$/, {
    message: 'API_PREFIX may only contain letters, digits, "-", "_" and "/"',
  })
  API_PREFIX: string = 'api/v1';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  API_VERSION: number = 1;

  @IsString()
  @IsNotEmpty()
  APP_NAME: string = 'Rs Stationers';

  @IsString()
  @Matches(/^postgres(ql)?:\/\/\S+$/, {
    message:
      'DATABASE_URL must be a postgres:// or postgresql:// connection string',
  })
  DATABASE_URL: string;

  /**
   * HS256 secret that customer `Token` headers are signed with. Kept exactly as
   * given, because tokens may be issued by another service with this secret.
   * Production refuses the `.env.example` placeholder; a secret under 32 bytes
   * only logs a warning (see `jwtSecretWarning`).
   */
  @IsString()
  @IsNotEmpty({ message: 'JWT_SECRET is required' })
  JWT_SECRET: string;

  /**
   * Serves the Swagger UI and document. Unset, it is on, except in
   * production (see `swaggerEnabled`).
   */
  @Transform(toOptionalBoolean)
  @IsOptional()
  @IsBoolean({ message: 'SWAGGER_ENABLED must be "true" or "false"' })
  SWAGGER_ENABLED?: boolean;

  @IsString()
  @Matches(/^\/?[A-Za-z0-9\-_/]+$/, {
    message: 'SWAGGER_PATH may only contain letters, digits, "-", "_" and "/"',
  })
  SWAGGER_PATH: string = 'api/docs';

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = '';

  /**
   * Proxies in front of the app that add to `X-Forwarded-For`, so `req.ip`
   * (rate limits, the activity log) is the client's address. Vercel and most
   * hosts have one; 0 when clients reach the app directly.
   */
  @Type(() => Number)
  @IsInt({ message: 'TRUST_PROXY_HOPS must be a whole number' })
  @Min(0)
  @Max(10)
  TRUST_PROXY_HOPS: number = 1;

  /**
   * Set by Vercel: `production`, `preview` or `development`. With
   * `production`, NODE_ENV must be `production` too.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  VERCEL_ENV?: string;

  /**
   * Public website address, e.g. https://rsstationers.com. Product share links
   * are built from it; without it they are null.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
    },
    { message: 'WEBSITE_URL must be an http:// or https:// URL' },
  )
  WEBSITE_URL?: string;

  /** Turns rate limiting off when false, e.g. for load tests. */
  @Transform(toBoolean)
  @IsBoolean({ message: 'RATE_LIMIT_ENABLED must be "true" or "false"' })
  RATE_LIMIT_ENABLED: boolean = true;

  /** SMTP server for emails. Without it, email is off and nothing is queued. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9.-]+$/, { message: 'SMTP_HOST must be a host name' })
  SMTP_HOST?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT: number = 587;

  /** True for implicit TLS (usually port 465); false upgrades with STARTTLS. */
  @Transform(toBoolean)
  @IsBoolean({ message: 'SMTP_SECURE must be "true" or "false"' })
  SMTP_SECURE: boolean = false;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  /** Sender of every email, e.g. `Rs Stationers <no-reply@example.com>`. */
  @Transform(emptyToUndefined)
  @ValidateIf(
    (env: EnvironmentVariables) => !!env.SMTP_HOST || !!env.EMAIL_FROM,
  )
  @IsString({ message: 'EMAIL_FROM is required when SMTP_HOST is set' })
  @Matches(/^(?:[^<>]+<\s*)?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\s*>?$/, {
    message:
      'EMAIL_FROM must be an email address, optionally as "Name <address>"',
  })
  EMAIL_FROM?: string;

  /** Where new-order notifications for the store go; none when unset. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEmail({}, { message: 'STORE_OWNER_EMAIL must be an email address' })
  STORE_OWNER_EMAIL?: string;

  /**
   * Secret that scheduled jobs (Vercel Cron) send as `Authorization: Bearer
   * <CRON_SECRET>`. Without it the job routes refuse every call.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(16, { message: 'CRON_SECRET must be at least 16 characters' })
  CRON_SECRET?: string;

  /**
   * 32 random bytes in base64 that encrypt stored credentials, such as the
   * Firebase service account. Without it none can be uploaded.
   */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message:
      'CREDENTIALS_ENCRYPTION_KEY must be 32 bytes in base64 (openssl rand -base64 32)',
  })
  CREDENTIALS_ENCRYPTION_KEY?: string;

  /** `cloudinary://<api key>:<api secret>@<cloud name>`, for picture uploads. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^cloudinary:\/\/[^:@\s]+:[^@\s]+@[A-Za-z0-9_-]+$/, {
    message:
      'CLOUDINARY_URL must look like cloudinary://<api key>:<api secret>@<cloud name>',
  })
  CLOUDINARY_URL?: string;

  /** Cloudinary folder uploads go into. */
  @IsString()
  @Matches(/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/, {
    message:
      'CLOUDINARY_FOLDER may only contain letters, digits, "-", "_" and "/"',
  })
  CLOUDINARY_FOLDER: string = 'rs-stationers';

  // --- System management (database backups, restore, redeploy) -----------
  // Development/test tooling. Every integration is optional and validated as
  // a group (see `systemConfigErrors`): all of its variables or none.

  /** Turns the /admin/system routes on. Refused in a production deployment. */
  @Transform(toOptionalBoolean)
  @IsOptional()
  @IsBoolean({ message: 'SYSTEM_MANAGEMENT_ENABLED must be "true" or "false"' })
  SYSTEM_MANAGEMENT_ENABLED?: boolean;

  /** Neon API key (a project-scoped key is enough). */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  NEON_API_KEY?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[a-z0-9-]{3,64}$/, {
    message: 'NEON_PROJECT_ID is not a Neon project id',
  })
  NEON_PROJECT_ID?: string;

  /** The only Neon branch restores may write to, e.g. `br-dev-123456`. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^br-[a-z0-9-]{3,64}$/, {
    message: 'NEON_DEV_BRANCH_ID must look like br-xxxx-xxxx',
  })
  NEON_DEV_BRANCH_ID?: string;

  /** Fine-grained GitHub token with only "Actions: read and write" on the repository. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  GITHUB_TOKEN?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, {
    message: 'GITHUB_REPO must be owner/name',
  })
  GITHUB_REPO?: string;

  /** Branch the backup and restore workflows run from. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[A-Za-z0-9._/-]{1,100}$/, {
    message: 'GITHUB_REF is not a branch name',
  })
  GITHUB_REF?: string;

  /** S3-compatible endpoint, e.g. https://<account>.r2.cloudflarestorage.com. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: false })
  S3_ENDPOINT?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  S3_REGION?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9.-]{2,62}$/, {
    message: 'S3_BUCKET is not a bucket name',
  })
  S3_BUCKET?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  S3_ACCESS_KEY_ID?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  S3_SECRET_ACCESS_KEY?: string;

  /** Days a portable backup is kept before it may be purged. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  BACKUP_RETENTION_DAYS: number = 30;

  /** Signs the per-job tokens the workflows use to report back. 32+ characters. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(32, {
    message: 'SYSTEM_WORKER_SECRET must be at least 32 characters',
  })
  SYSTEM_WORKER_SECRET?: string;

  /** Public base URL of this deployment; the workflows call back to it. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  SYSTEM_CALLBACK_BASE_URL?: string;

  /** Vercel Deploy Hook of the DEVELOPMENT branch. Treated as a secret. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(
    /^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\/[A-Za-z0-9_/-]+$/,
    {
      message: 'VERCEL_DEPLOY_HOOK_URL must be a Vercel deploy hook URL',
    },
  )
  VERCEL_DEPLOY_HOOK_URL?: string;

  /** Git branch the deploy hook builds. Anything but this is refused when read back. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @Matches(/^[A-Za-z0-9._/-]{1,100}$/, {
    message: 'VERCEL_DEV_BRANCH is not a branch name',
  })
  VERCEL_DEV_BRANCH?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  VERCEL_API_TOKEN?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  VERCEL_PROJECT_ID?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  VERCEL_TEAM_ID?: string;

  /** URL the post-redeploy health check calls (the development API's /health). */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  APP_HEALTH_URL?: string;

  /** Minimum seconds between two redeploy requests. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3600)
  REDEPLOY_COOLDOWN_SECONDS: number = 120;
}

/** What each system integration needs; all of a group or none. */
const SYSTEM_GROUPS: Record<string, readonly (keyof EnvironmentVariables)[]> = {
  Neon: ['NEON_API_KEY', 'NEON_PROJECT_ID', 'NEON_DEV_BRANCH_ID'],
  GitHub: ['GITHUB_TOKEN', 'GITHUB_REPO', 'GITHUB_REF'],
  'Object storage': [
    'S3_ENDPOINT',
    'S3_REGION',
    'S3_BUCKET',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ],
};

/** Problems with the system-management variables, as lines for the error list. */
export function systemConfigErrors(env: EnvironmentVariables): string[] {
  const errors: string[] = [];
  for (const [name, keys] of Object.entries(SYSTEM_GROUPS)) {
    const missing = keys.filter((key) => !env[key]);
    if (missing.length > 0 && missing.length < keys.length) {
      errors.push(
        `  - ${name}: set all of ${keys.join(', ')} or none (missing ${missing.join(', ')})`,
      );
    }
  }
  if (env.VERCEL_ENV === VERCEL_PRODUCTION && env.SYSTEM_MANAGEMENT_ENABLED) {
    errors.push(
      '  - SYSTEM_MANAGEMENT_ENABLED: system management is for development and preview deployments; it cannot be on in a Vercel production deployment',
    );
  }
  if (env.VERCEL_API_TOKEN && !env.VERCEL_PROJECT_ID) {
    errors.push('  - VERCEL_PROJECT_ID: required with VERCEL_API_TOKEN');
  }
  return errors;
}

/** The `JWT_SECRET` in `.env.example`, which production refuses. */
export const JWT_SECRET_PLACEHOLDER =
  'change-me-to-a-random-secret-of-at-least-32-bytes';

/** HS256 wants a key at least as long as its hash: 32 bytes. */
export const MIN_JWT_SECRET_BYTES = 32;

/**
 * A warning when `secret` is shorter than HS256 wants, or null. Only a
 * warning: the secret may be shared with another service that issues tokens,
 * so the app cannot refuse it.
 */
export function jwtSecretWarning(secret: string): string | null {
  const bytes = Buffer.byteLength(secret, 'utf8');
  return bytes < MIN_JWT_SECRET_BYTES
    ? `JWT_SECRET is ${bytes} bytes; tokens signed with it are easier to forge. Use at least ${MIN_JWT_SECRET_BYTES} random bytes (e.g. openssl rand -base64 32).`
    : null;
}

/** Whether Swagger is served: SWAGGER_ENABLED, or off in production when unset. */
export function swaggerEnabled(env: EnvironmentVariables): boolean {
  return env.SWAGGER_ENABLED ?? env.NODE_ENV !== Environment.Production;
}

/**
 * A warning when production allows no browser origin, or null. Not an
 * error: an API that only apps call needs none.
 */
export function corsOriginsWarning(
  isProduction: boolean,
  corsOrigins: readonly string[],
): string | null {
  return isProduction && corsOrigins.length === 0
    ? 'CORS_ORIGINS is empty: browsers will not let the website or the admin call the API. List their origins, e.g. https://rsstationers.com.'
    : null;
}

/**
 * Validates and converts raw environment variables. Throws a single error that
 * lists every invalid or missing variable, so misconfiguration fails at startup.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config);
  const details = validateSync(validated, { skipMissingProperties: false }).map(
    (error) => {
      const messages = Object.values(error.constraints ?? {}).join('; ');
      return `  - ${error.property}: ${messages}`;
    },
  );

  if (
    validated.NODE_ENV === Environment.Production &&
    typeof validated.JWT_SECRET === 'string' &&
    validated.JWT_SECRET.trim() === JWT_SECRET_PLACEHOLDER
  ) {
    details.push(
      '  - JWT_SECRET: JWT_SECRET is the .env.example placeholder; set a random secret in production',
    );
  }

  if (
    validated.VERCEL_ENV === VERCEL_PRODUCTION &&
    validated.NODE_ENV !== Environment.Production
  ) {
    details.push(
      `  - NODE_ENV: NODE_ENV must be production in a Vercel production deployment (VERCEL_ENV=production), not ${String(validated.NODE_ENV)}`,
    );
  }

  details.push(...systemConfigErrors(validated));

  if (details.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${details.join('\n')}`,
    );
  }

  return validated;
}
