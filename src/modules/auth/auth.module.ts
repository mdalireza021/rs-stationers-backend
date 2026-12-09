import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { JwtModule } from '@nestjs/jwt';
import type { AppConfig } from '../../config/configuration.js';
import { CustomerTokenProvider } from './customer-token.provider.js';
import { CustomerTokenService } from './customer-token.service.js';

/**
 * Customer authentication. `AuthenticationModule` registers a global guard:
 * every route needs a valid `Token` unless it is marked `@Public()` or
 * `@Authenticate({ optional: true })`. Read the customer with
 * `@CurrentUser()` or `AuthenticationContext`. Issue tokens with
 * `CustomerTokenService`.
 *
 * `AuthorizationModule` adds a second global guard that denies every route
 * declaring no check: mark customer and guest routes `@Can.Anyone()`, and
 * admin routes `@RequirePermission(...)`. `@Public()` routes need neither.
 */
@Module({
  imports: [
    // No accessToken options: tokens are verified by CustomerTokenProvider
    // with JWT_SECRET exactly as configured.
    AuthenticationModule.forRoot({}),
    // After AuthenticationModule: its guard must set the user first.
    AuthorizationModule.forRoot(),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => ({
        secret: config.get('auth.jwtSecret', { infer: true }),
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  providers: [CustomerTokenProvider, CustomerTokenService],
  exports: [CustomerTokenService],
})
export class AuthModule {}
