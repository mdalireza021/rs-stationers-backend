import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import type { AppConfig } from '../../config/configuration.js';
import { CustomerTokenProvider } from './customer-token.provider.js';
import { CustomerTokenService } from './customer-token.service.js';
import {
  RevokedToken,
  RevokedTokenSchema,
} from './schemas/revoked-token.schema.js';

/**
 * Customer authentication. `AuthenticationModule` registers a global guard:
 * every route needs a valid `Token` unless it is marked `@Public()` or
 * `@Authenticate({ optional: true })`. Read the customer with
 * `@CurrentUser()` or `AuthenticationContext`. Issue tokens with
 * `CustomerTokenService`.
 */
@Module({
  imports: [
    // No accessToken options: tokens are verified by CustomerTokenProvider
    // with JWT_SECRET exactly as configured.
    AuthenticationModule.forRoot({}),
    MongooseModule.forFeature([
      { name: RevokedToken.name, schema: RevokedTokenSchema },
    ]),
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
