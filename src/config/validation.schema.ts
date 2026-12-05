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

/**
 * Schema for the process environment. Defaults apply when a variable is unset;
 * MONGODB_URI and JWT_SECRET are required.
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
  @Matches(/^mongodb(\+srv)?:\/\/\S+$/, {
    message:
      'MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string',
  })
  MONGODB_URI: string;

  /**
   * HS256 secret that customer `Token` headers are signed with. Kept exactly as
   * given, because tokens may be issued by another service with this secret.
   */
  @IsString()
  @IsNotEmpty({ message: 'JWT_SECRET is required' })
  JWT_SECRET: string;

  @Transform(toBoolean)
  @IsBoolean({ message: 'SWAGGER_ENABLED must be "true" or "false"' })
  SWAGGER_ENABLED: boolean = true;

  @IsString()
  @Matches(/^\/?[A-Za-z0-9\-_/]+$/, {
    message: 'SWAGGER_PATH may only contain letters, digits, "-", "_" and "/"',
  })
  SWAGGER_PATH: string = 'api/docs';

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = '';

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
}

/**
 * Validates and converts raw environment variables. Throws a single error that
 * lists every invalid or missing variable, so misconfiguration fails at startup.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors
      .map((error) => {
        const messages = Object.values(error.constraints ?? {}).join('; ');
        return `  - ${error.property}: ${messages}`;
      })
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  return validated;
}
