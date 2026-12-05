import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { CustomerAdminService } from './customer-admin.service.js';
import {
  AdminCustomerDto,
  AdminCustomerListQueryDto,
  AdminCustomerPageDto,
  AdminCustomerPageResponseDto,
  AdminCustomerResponseDto,
  CustomerActiveFormDto,
  CustomerRolesFormDto,
} from './dto/admin/admin-customer.dto.js';

const CUSTOMER_ID = 'customerId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageCustomers` permission.';

const CUSTOMER_ID_PARAM = ApiParam({
  name: CUSTOMER_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such customer.',
  type: ApiErrorResponseDto,
});

const LAST_ADMIN_DOCS = ApiConflictResponse({
  description:
    'The change would leave no other active customer with the `ManageCustomers` permission, e.g. two administrators taking it from each other at once.',
  type: ApiErrorResponseDto,
});

const REFUSED_DOCS = (what: string) =>
  ApiBadRequestResponse({
    description: `The headers or the body are invalid, or ${what}. \`errors\` lists every problem.`,
    type: ApiErrorResponseDto,
  });

@ApiTags(API_TAGS.ADMIN_CUSTOMERS)
@RequirePermission(Permission.ManageCustomers)
@Controller('admin/customers')
export class AdminCustomerController {
  constructor(private readonly customers: CustomerAdminService) {}

  @Get()
  @ResponseMessage('Customers')
  @ApiOperation({
    summary: 'List customers',
    description: `${ADMIN_NOTE} Returns a page of customers, newest first. Search by part of the email, name or phone, or by customer id; filter by role or by whether the account is active.`,
  })
  @ApiOkResponse({ type: AdminCustomerPageResponseDto })
  list(
    @Query() query: AdminCustomerListQueryDto,
  ): Promise<AdminCustomerPageDto> {
    return this.customers.list(query);
  }

  @Get(':customerId')
  @ResponseMessage('Customer')
  @ApiOperation({
    summary: 'Get a customer',
    description: `${ADMIN_NOTE} Returns the profile, roles, sign-in state and address book. Never the password.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCustomerDto> {
    return this.customers.get(customerId);
  }

  @Put(':customerId/roles')
  @ResponseMessage('Roles saved')
  @ApiOperation({
    summary: "Set a customer's roles",
    description: `${ADMIN_NOTE} Replaces the roles; they apply on the customer's next request. \`Registered\` must stay, and you cannot take away your own \`ManageCustomers\` permission. Taking it from someone else needs another active customer who keeps it.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @REFUSED_DOCS('the roles leave out Registered or remove your own access')
  @LAST_ADMIN_DOCS
  @NOT_FOUND_DOCS
  setRoles(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Body() form: CustomerRolesFormDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminCustomerDto> {
    return this.customers.setRoles(customerId, form.roles, admin.customerId);
  }

  @Put(':customerId/active')
  @ResponseMessage('Customer saved')
  @ApiOperation({
    summary: 'Activate or deactivate a customer',
    description: `${ADMIN_NOTE} A deactivated customer cannot sign in, and their tokens are rejected at once, also after activating them again; activating lets them sign in again. You cannot deactivate yourself, nor the last other active customer with \`ManageCustomers\`.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @REFUSED_DOCS('you tried to deactivate yourself')
  @LAST_ADMIN_DOCS
  @NOT_FOUND_DOCS
  setActive(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Body() form: CustomerActiveFormDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminCustomerDto> {
    return this.customers.setActive(customerId, form.active, admin.customerId);
  }

  @Post(':customerId/unlock')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Customer unlocked')
  @ApiOperation({
    summary: 'Unlock sign-in',
    description: `${ADMIN_NOTE} Lifts the 15-minute sign-in lockout that follows 5 wrong passwords, and clears the count of wrong passwords. To keep a customer out for good, deactivate them instead.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @NOT_FOUND_DOCS
  unlock(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCustomerDto> {
    return this.customers.unlock(customerId);
  }
}
