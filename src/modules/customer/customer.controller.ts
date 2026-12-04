import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import { CustomerService } from './customer.service.js';
import { CustomerLoginResponseDto } from './dto/customer-login-response.dto.js';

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
    summary: 'Customer Login',
    description:
      'Requires the `deviceId` header; no `Token` is needed. Returns the customer profile, the registration field settings and the customer `Token`. Every property may be null. Currently returns a sample customer: credential checks are not implemented yet.',
  })
  @ApiOkResponse({
    description: 'The signed-in customer and their token.',
    type: CustomerLoginResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'The `deviceId` header is missing or invalid.',
    type: ApiErrorResponseDto,
  })
  login(): Promise<CustomerLoginResponseDto> {
    return this.customerService.login();
  }
}
