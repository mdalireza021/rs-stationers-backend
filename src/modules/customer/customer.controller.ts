import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import { CurrentSession, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  API_TAGS,
  CLIENT_HEADERS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';
import { toCustomerInfoDto } from './customer.mapper.js';
import { CustomerService } from './customer.service.js';
import {
  CustomerChangePasswordRequestDto,
  CustomerChangePasswordResponseDto,
} from './dto/customer-change-password.dto.js';
import {
  CustomerInfoRequestDto,
  CustomerInfoResponseDto,
} from './dto/customer-info-envelope.dto.js';
import { CustomerLoginFormResponseDto } from './dto/customer-login-form.dto.js';
import { CustomerLoginRequestDto } from './dto/customer-login-request.dto.js';
import { CustomerLoginResponseDto } from './dto/customer-login-response.dto.js';
import { CustomerLogoutResponseDto } from './dto/customer-logout-response.dto.js';
import {
  CustomerRegisterFormResponseDto,
  CustomerRegisterRequestDto,
} from './dto/customer-register.dto.js';

/** Request example for Swagger only: a filled-in profile form. */
const CUSTOMER_FORM_EXAMPLE = {
  ...toCustomerInfoDto(null, {
    districts: [{ id: 14, name: 'Dhaka' }],
    cities: [],
  }),
  Email: 'customer@example.com',
  Gender: 'F',
  FirstName: 'Jane',
  LastName: 'Doe',
  DateOfBirth: '1995-04-12T00:00:00+06:00',
  StreetAddress: 'House 12, Road 5',
  ZipPostalCode: '1216',
  Area: 'Mirpur 10',
  Phone: '+8801700000000',
  Newsletter: true,
};

const BAD_REQUEST_DOCS = ApiBadRequestResponse({
  description:
    'The `deviceId` header is missing or invalid, or the body failed validation. `ErrorList` names each problem.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.CUSTOMER)
// Errors use the mobile app's Data/Message/ErrorList envelope too.
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('customer')
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Get('login')
  // Signing in is how a customer gets a Token, so none is required here.
  @Public()
  // The mobile app expects its own Data/Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
  @ApiOperation({
    summary: 'Get customer login configuration',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns the login form and its default values. Every property may be null.',
  })
  @ApiOkResponse({
    description: 'The login form defaults.',
    type: CustomerLoginFormResponseDto,
  })
  @BAD_REQUEST_DOCS
  getLogin(): Promise<CustomerLoginFormResponseDto> {
    return this.customerService.getLogin();
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Public()
  @SkipResponseWrap()
  @ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
  @ApiOperation({
    summary: 'Customer login',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Signs in with `Email` and `Password` (phone sign-in is not available). Every property of `Data` must be sent and may be null. Returns the customer profile and a customer `Token` (valid 30 days). After 5 wrong passwords in a row, even sent at once, sign-in is locked for 15 minutes: 429 with `Retry-After`.',
  })
  @ApiBody({
    type: CustomerLoginRequestDto,
    examples: {
      email: {
        summary: 'Email and password',
        value: {
          Data: {
            Phone: null,
            Otp: null,
            ChoosenEmail: null,
            Email: 'customer@example.com',
            PhoneEnabled: false,
            Password: '123456',
            RememberMe: false,
          },
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'The customer and their token.',
    type: CustomerLoginResponseDto,
  })
  @BAD_REQUEST_DOCS
  @ApiUnauthorizedResponse({
    description: 'Wrong email or password (the same message for both).',
    type: MobileErrorResponseDto,
  })
  @RateLimit(RATE_LIMITS.signIn, {
    errorType: MobileErrorResponseDto,
    description:
      'Sign-in is locked for 15 minutes after 5 wrong passwords, or too many requests. `Retry-After` says for how many seconds.',
  })
  @ApiForbiddenResponse({
    description:
      'The password is right, but an administrator deactivated the account.',
    type: MobileErrorResponseDto,
  })
  login(
    @Body() request: CustomerLoginRequestDto,
    @Client() client: ClientInfo | undefined,
  ): Promise<CustomerLoginResponseDto> {
    return this.customerService.login(request, client);
  }

  @Get('register')
  // Registering is how a customer gets a Token, so none is required here.
  @Public()
  @SkipResponseWrap()
  @ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
  @ApiOperation({
    summary: 'Get customer registration configuration',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns the empty registration form (customer values and `Password` are null), which fields are shown (`*Enabled`) and mandatory (`*Required`), and the district and city lists.',
  })
  @ApiOkResponse({
    description: 'The registration form and settings.',
    type: CustomerRegisterFormResponseDto,
  })
  @BAD_REQUEST_DOCS
  getRegister(): Promise<CustomerRegisterFormResponseDto> {
    return this.customerService.getRegister();
  }

  @Post('register')
  @RateLimit(RATE_LIMITS.register, { errorType: MobileErrorResponseDto })
  @HttpCode(HttpStatus.OK)
  @Public()
  @SkipResponseWrap()
  @ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
  @ApiOperation({
    summary: 'Customer registration',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Send the registration form under `Data`: every property must be present and may be null, except `Email` (a valid email), `FirstName`, `LastName`, `Phone` and `Password` (at least 6 characters), which are required. Text is trimmed and blank text is saved as null; the `*Enabled` / `*Required` flags and lists are store settings and are ignored. Returns the saved profile and a customer `Token` (valid 30 days).',
  })
  @ApiBody({
    type: CustomerRegisterRequestDto,
    examples: {
      form: {
        summary: 'Registration form',
        value: { Data: { ...CUSTOMER_FORM_EXAMPLE, Password: '123456' } },
      },
    },
  })
  @ApiOkResponse({
    description: 'The registered customer and their token.',
    type: CustomerLoginResponseDto,
  })
  @BAD_REQUEST_DOCS
  @ApiConflictResponse({
    description: 'The email or phone is already registered.',
    type: MobileErrorResponseDto,
  })
  register(
    @Body() request: CustomerRegisterRequestDto,
    @Client() client: ClientInfo | undefined,
  ): Promise<CustomerLoginResponseDto> {
    return this.customerService.register(request, client);
  }

  @Get('info')
  // No @Public(): the global authentication guard requires a valid Token.
  @Can.Anyone()
  @SkipResponseWrap()
  @ApiClientHeaders('required', MobileErrorResponseDto)
  @ApiOperation({
    summary: 'Get customer info',
    description:
      "Requires the `deviceId` header and a valid customer `Token`. Returns the signed-in customer's saved profile, which fields are shown (`*Enabled`) and mandatory (`*Required`), and the district and city lists with the saved ones `Selected`. A token of a deleted account, or one issued before the account existed, is rejected with 401.",
  })
  @ApiOkResponse({
    description: "The signed-in customer's profile.",
    type: CustomerInfoResponseDto,
  })
  getInfo(
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerInfoResponseDto> {
    return this.customerService.getInfo(session);
  }

  @Post('info')
  @Can.Anyone()
  @HttpCode(HttpStatus.OK)
  @SkipResponseWrap()
  @ApiClientHeaders('required', MobileErrorResponseDto)
  @ApiOperation({
    summary: 'Update customer info',
    description:
      'Requires the `deviceId` header and a valid customer `Token`. Send the edited profile under `Data`: every property must be present and may be null, except `Email`, which must stay a valid email, and `FirstName`, `LastName` and `Phone`, which are required. Text is trimmed and blank text is saved as null; the `*Enabled` / `*Required` flags and lists are store settings and are ignored. To change `Email`, also send the current `Password`: a wrong one counts as a failed sign-in (after 5, 429 for 15 minutes). The change stops any pending password recovery link, and the old address gets a notice. Returns the saved profile with a success message.',
  })
  @ApiBody({
    type: CustomerInfoRequestDto,
    examples: {
      profile: {
        summary: 'Edited profile',
        value: { Data: CUSTOMER_FORM_EXAMPLE },
      },
    },
  })
  @ApiOkResponse({
    description: 'Customer Info updated successfully.',
    type: CustomerInfoResponseDto,
  })
  @ApiConflictResponse({
    description: 'The email or phone belongs to another customer.',
    type: MobileErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description:
      'Sign-in is locked after 5 wrong passwords; `Retry-After` says for how many seconds.',
    type: MobileErrorResponseDto,
  })
  updateInfo(
    @CurrentSession() session: CustomerTokenClaims,
    @Body() request: CustomerInfoRequestDto,
  ): Promise<CustomerInfoResponseDto> {
    return this.customerService.updateInfo(session, request);
  }

  @Post('changepassword')
  @Can.Anyone()
  @HttpCode(HttpStatus.OK)
  @SkipResponseWrap()
  @ApiClientHeaders('required', MobileErrorResponseDto)
  @ApiOperation({
    summary: 'Change password',
    description: `Requires the \`deviceId\` header and a valid customer \`Token\`. Send the current password and the new one twice; the new one needs at least 6 characters and must differ from the old one. Every token issued before the change is rejected from then on, the one sent included, so other devices are signed out: keep the new \`Token\` returned. A wrong old password counts as a failed sign-in: after 5, sign-in and password changes are locked for 15 minutes (429 with \`Retry-After\`).`,
  })
  @ApiBody({
    type: CustomerChangePasswordRequestDto,
    examples: {
      change: {
        summary: 'New password',
        value: {
          Data: {
            OldPassword: '123456',
            NewPassword: 'n3w-secret',
            ConfirmNewPassword: 'n3w-secret',
          },
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Password was changed; a new token.',
    type: CustomerChangePasswordResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The headers or the body are invalid, the new password is not confirmed or equals the old one, or the old password is wrong.',
    type: MobileErrorResponseDto,
  })
  @RateLimit(RATE_LIMITS.changePassword, {
    errorType: MobileErrorResponseDto,
    description:
      'Locked for 15 minutes after 5 wrong passwords, or too many requests.',
  })
  changePassword(
    @CurrentSession() session: CustomerTokenClaims,
    @Body() request: CustomerChangePasswordRequestDto,
    @Client() client: ClientInfo | undefined,
  ): Promise<CustomerChangePasswordResponseDto> {
    return this.customerService.changePassword(
      session,
      request,
      new Date(),
      client?.deviceId,
    );
  }

  @Get('logout')
  // Public on purpose: signing out must work even with an expired token.
  @Public()
  // The mobile app expects its own Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiSecurity({
    [SECURITY_SCHEMES.DEVICE_ID]: [],
    [SECURITY_SCHEMES.TOKEN]: [],
  })
  @ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
  @ApiOperation({
    summary: 'Customer Logout',
    description:
      'Requires the `deviceId` header. Signs out the `Token` sent with it: from now on it is rejected. Always succeeds, even without a token, with an invalid or expired one, or when signing out twice, so the app can always finish signing out.',
  })
  @ApiOkResponse({
    description: 'Customer logged out successfully.',
    type: CustomerLogoutResponseDto,
  })
  @BAD_REQUEST_DOCS
  logout(
    @Headers(CLIENT_HEADERS.TOKEN_KEY) token: string | undefined,
    @Client() client: ClientInfo | undefined,
  ): Promise<CustomerLogoutResponseDto> {
    return this.customerService.logout(token, client?.deviceId);
  }
}
