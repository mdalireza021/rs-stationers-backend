import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import { CustomerService } from './customer.service.js';
import { CustomerLoginFormResponseDto } from './dto/customer-login-form.dto.js';
import { CustomerLoginRequestDto } from './dto/customer-login-request.dto.js';
import { CustomerLoginResponseDto } from './dto/customer-login-response.dto.js';
import { CustomerLogoutResponseDto } from './dto/customer-logout-response.dto.js';

@ApiTags(API_TAGS.CUSTOMER)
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
  @ApiBadRequestResponse({
    description: 'The `deviceId` header is missing or invalid.',
    type: ApiErrorResponseDto,
  })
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
      'Requires the `deviceId` header; no `Token` is needed. Every property of `Data` must be sent and may be null. Returns the customer profile, the registration field settings and the customer `Token`. **Mock:** credentials are not checked yet, and every request gets the same mock customer and placeholder token.',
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
            Email: 'test@gmail.com',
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
  @ApiBadRequestResponse({
    description:
      'The `deviceId` header is missing or invalid, or the body failed validation.',
    type: ApiErrorResponseDto,
  })
  login(
    @Body() request: CustomerLoginRequestDto,
  ): Promise<CustomerLoginResponseDto> {
    return this.customerService.login(request);
  }

  @Get('logout')
  // No @Public(): the global authentication guard requires a valid Token.
  // The mobile app expects its own Message/ErrorList envelope.
  @SkipResponseWrap()
  @ApiClientHeaders('required')
  @ApiOperation({
    summary: 'Customer Logout',
    description:
      'Requires the `deviceId` header and a valid customer `Token`. Signs the customer out. Every property may be null.',
  })
  @ApiOkResponse({
    description: 'Customer logged out successfully.',
    type: CustomerLogoutResponseDto,
  })
  logout(): Promise<CustomerLogoutResponseDto> {
    return this.customerService.logout();
  }
}
