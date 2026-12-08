import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';
import {
  CustomerPasswordRecoveryCheckRequestDto,
  CustomerPasswordRecoveryCheckResponseDto,
  CustomerPasswordRecoveryConfirmRequestDto,
  CustomerPasswordRecoveryRequestDto,
  CustomerPasswordRecoveryResponseDto,
} from './dto/customer-password-recovery.dto.js';
import { PasswordRecoveryService } from './password-recovery.service.js';

const TOKEN_EXAMPLE = 'mJx1v0bq3l3dHq3S2xY8m3oQnA7p1kq3Rw9tGd4LZb0';

const INVALID_LINK_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, or the link is wrong, already used or expired.',
  type: MobileErrorResponseDto,
});

/**
 * Password recovery for customers who forgot their password: no `Token` is
 * needed. The email links to the website's `/passwordrecovery/confirm`
 * page, which sends the link's token here.
 */
@ApiTags(API_TAGS.CUSTOMER)
@Public()
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
@Controller('customer/passwordrecovery')
export class PasswordRecoveryController {
  constructor(private readonly recovery: PasswordRecoveryService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Password recovery',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Emails a link to set a new password to the account with this email, if there is an active one. The link opens `<WEBSITE_URL>/passwordrecovery/confirm?token=...` and works once, for 60 minutes; a newer link replaces it. The answer is the same whether or not the email belongs to an account, and an account gets at most one email every 2 minutes.',
  })
  @ApiBody({
    type: CustomerPasswordRecoveryRequestDto,
    examples: {
      email: {
        summary: 'Email',
        value: { Data: { Email: 'customer@example.com' } },
      },
    },
  })
  @ApiOkResponse({
    description: 'The same message whether or not an email was sent.',
    type: CustomerPasswordRecoveryResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The headers or the body are invalid.',
    type: MobileErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'The store has not set up email (SMTP) or `WEBSITE_URL`.',
    type: MobileErrorResponseDto,
  })
  @RateLimit(RATE_LIMITS.passwordRecovery, {
    errorType: MobileErrorResponseDto,
  })
  request(
    @Body() request: CustomerPasswordRecoveryRequestDto,
  ): Promise<CustomerPasswordRecoveryResponseDto> {
    return this.recovery.request(request);
  }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check a password recovery link',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Says whether the link still works and for which account, so the page can show the form or ask for a new link. Changes nothing.',
  })
  @ApiBody({
    type: CustomerPasswordRecoveryCheckRequestDto,
    examples: {
      token: { summary: 'Token', value: { Data: { Token: TOKEN_EXAMPLE } } },
    },
  })
  @ApiOkResponse({
    description: 'The link works.',
    type: CustomerPasswordRecoveryCheckResponseDto,
  })
  @INVALID_LINK_DOCS
  @RateLimit(RATE_LIMITS.passwordRecoveryConfirm, {
    errorType: MobileErrorResponseDto,
  })
  check(
    @Body() request: CustomerPasswordRecoveryCheckRequestDto,
  ): Promise<CustomerPasswordRecoveryCheckResponseDto> {
    return this.recovery.check(request.Data.Token);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set a new password with a recovery link',
    description:
      "Requires the `deviceId` header; no `Token` is needed. Sets the new password (at least 6 characters, sent twice) with the link's token, which then stops working. Every customer token issued before is rejected from then on, and a sign-in lockout is lifted; sign in with the new password.",
  })
  @ApiBody({
    type: CustomerPasswordRecoveryConfirmRequestDto,
    examples: {
      confirm: {
        summary: 'New password',
        value: {
          Data: {
            Token: TOKEN_EXAMPLE,
            NewPassword: 'n3w-secret',
            ConfirmNewPassword: 'n3w-secret',
          },
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Your password has been changed.',
    type: CustomerPasswordRecoveryResponseDto,
  })
  @INVALID_LINK_DOCS
  @RateLimit(RATE_LIMITS.passwordRecoveryConfirm, {
    errorType: MobileErrorResponseDto,
  })
  confirm(
    @Body() request: CustomerPasswordRecoveryConfirmRequestDto,
  ): Promise<CustomerPasswordRecoveryResponseDto> {
    return this.recovery.confirm(request);
  }
}
