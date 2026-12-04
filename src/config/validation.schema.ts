import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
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
