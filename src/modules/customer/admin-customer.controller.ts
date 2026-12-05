import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  type StreamableFile,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  CSV_EXPORT_NOTE,
  CsvExportRoute,
} from '../../common/csv/csv-export.decorator.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import {
  AdminEmptyResponseDto,
  ApiErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { AuditRead } from '../activity-log/activity-log.decorators.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { CustomerAdminService } from './customer-admin.service.js';
import {
  AdminCustomerCreateFormDto,
  AdminCustomerPasswordFormDto,
  AdminCustomerProfileFormDto,
  AdminPasswordRecoverySentDto,
  AdminPasswordRecoverySentResponseDto,
} from './dto/admin/admin-customer-form.dto.js';
import {
  AdminCustomerDto,
  AdminCustomerFilterQueryDto,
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
    'The customer was deleted, or the change would leave no other active customer with the `ManageCustomers` permission, e.g. two administrators taking it from each other at once.',
  type: ApiErrorResponseDto,
});

const DELETED_DOCS = ApiConflictResponse({
  description: 'The customer was deleted; a deleted customer cannot change.',
  type: ApiErrorResponseDto,
});

const PROFILE_CONFLICT_DOCS = ApiConflictResponse({
  description:
    'Another customer has the email or phone, or the customer was deleted.',
  type: ApiErrorResponseDto,
});

const PROFILE_RULES =
  "The profile follows the rules of the app's profile form: the email is required and unique, the phone unique and 7 to 15 digits, and a field the store requires must be filled in; blank text is stored as null.";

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
    description: `${ADMIN_NOTE} Returns a page of customers, newest first. Search by part of the email, name or phone, or by customer id; filter by role or by whether the account is active. Deleted customers are listed only with \`deleted=true\`.`,
  })
  @ApiOkResponse({ type: AdminCustomerPageResponseDto })
  list(
    @Query() query: AdminCustomerListQueryDto,
  ): Promise<AdminCustomerPageDto> {
    return this.customers.list(query);
  }

  @Get('export')
  @CsvExportRoute()
  @AuditRead()
  @ApiOperation({
    summary: 'Export customers',
    description: `${ADMIN_NOTE} The customers that pass the list's filters, newest first, one line each with the profile, roles and state; never passwords or addresses. ${CSV_EXPORT_NOTE}`,
  })
  export(@Query() query: AdminCustomerFilterQueryDto): Promise<StreamableFile> {
    return this.customers.export(query);
  }

  @Post()
  @ResponseMessage('Customer created')
  @ApiOperation({
    summary: 'Create a customer',
    description: `${ADMIN_NOTE} ${PROFILE_RULES} Without a password, the customer cannot sign in until they set one: send them a password recovery link. Roles default to Registered, which they must include.`,
  })
  @ApiCreatedResponse({ type: AdminCustomerResponseDto })
  @REFUSED_DOCS('the profile or the roles break a rule')
  @ApiConflictResponse({
    description: 'Another customer has the email or phone.',
    type: ApiErrorResponseDto,
  })
  create(@Body() form: AdminCustomerCreateFormDto): Promise<AdminCustomerDto> {
    return this.customers.create(form);
  }

  @Get(':customerId')
  @ResponseMessage('Customer')
  @ApiOperation({
    summary: 'Get a customer',
    description: `${ADMIN_NOTE} Returns the profile, roles, sign-in state and address book, also of a deleted customer. Never the password.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCustomerDto> {
    return this.customers.get(customerId);
  }

  @Put(':customerId')
  @ResponseMessage('Customer saved')
  @ApiOperation({
    summary: "Replace a customer's profile",
    description: `${ADMIN_NOTE} ${PROFILE_RULES} A new email drops a pending password recovery link and the sign-in lockout, and the old address is told of the change. Your own email changes from your account, with your password.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @REFUSED_DOCS('the profile breaks a rule, or it changes your own email')
  @PROFILE_CONFLICT_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Body() form: AdminCustomerProfileFormDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminCustomerDto> {
    return this.customers.update(customerId, form, admin.customerId);
  }

  @Delete(':customerId')
  @ResponseMessage('Customer deleted')
  @ApiOperation({
    summary: 'Delete a customer',
    description: `${ADMIN_NOTE} Keeps the record, as nopCommerce does, for the orders and reports that refer to it: the customer is signed out everywhere and cannot sign in or change again, their email and phone are free for a new account (the old ones stay in \`deletedEmail\` and \`deletedPhone\`), and their address book, cart and wishlist go. Deleted customers leave the list unless it asks for \`deleted=true\`. You cannot delete yourself, nor the last other active customer with \`ManageCustomers\`.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @REFUSED_DOCS('you tried to delete yourself')
  @LAST_ADMIN_DOCS
  @NOT_FOUND_DOCS
  async remove(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<null> {
    await this.customers.remove(customerId, admin.customerId);
    return null;
  }

  @Put(':customerId/password')
  @ResponseMessage('Password changed')
  @ApiOperation({
    summary: "Set a customer's password",
    description: `${ADMIN_NOTE} Signs the customer out on every device and lifts any sign-in lockout; a pending recovery link stops working. Your own password changes from your account, with the current one. To let the customer choose a password instead, send them a recovery link.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminCustomerResponseDto })
  @REFUSED_DOCS('it is your own account')
  @DELETED_DOCS
  @NOT_FOUND_DOCS
  setPassword(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Body() form: AdminCustomerPasswordFormDto,
    @CurrentUser() admin: AuthenticatedCustomer,
  ): Promise<AdminCustomerDto> {
    return this.customers.setPassword(
      customerId,
      form.password,
      admin.customerId,
    );
  }

  @Post(':customerId/password-recovery')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password recovery link sent')
  @ApiOperation({
    summary: 'Send a password recovery link',
    description: `${ADMIN_NOTE} Emails the customer the storefront's link to set a new password, valid for an hour; a link sent before stops working. At most one link every 2 minutes per customer, whoever asks.`,
  })
  @CUSTOMER_ID_PARAM
  @ApiOkResponse({ type: AdminPasswordRecoverySentResponseDto })
  @ApiConflictResponse({
    description: 'The customer was deleted, is deactivated or has no email.',
    type: ApiErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  @ApiTooManyRequestsResponse({
    description:
      'A link was sent in the last 2 minutes; `Retry-After` says when to try again.',
    type: ApiErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Email is not configured, or `WEBSITE_URL` is not set.',
    type: ApiErrorResponseDto,
  })
  async sendPasswordRecovery(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminPasswordRecoverySentDto> {
    return { sentTo: await this.customers.sendPasswordRecovery(customerId) };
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
  @DELETED_DOCS
  @NOT_FOUND_DOCS
  unlock(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCustomerDto> {
    return this.customers.unlock(customerId);
  }
}
