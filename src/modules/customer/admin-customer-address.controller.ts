import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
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
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { CustomerAddressAdminService } from './customer-address-admin.service.js';
import { MAX_CUSTOMER_ADDRESSES } from './customer.constants.js';
import {
  AdminCustomerAddressFormDto,
  AdminCustomerAddressListResponseDto,
  AdminCustomerAddressResponseDto,
} from './dto/admin/admin-customer-form.dto.js';
import type { AdminCustomerAddressDto } from './dto/admin/admin-customer.dto.js';

const CUSTOMER_ID = 'customerId';
const ADDRESS_ID = 'addressId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageCustomers` permission.';
const ADDRESS_RULES = `The same rules as the customer's own address book: names, phone, district and street are required, the district must be published, and so must the city, which a district with published cities needs. At most ${MAX_CUSTOMER_ADDRESSES} addresses. Orders keep their own copy of an address.`;

const idParam = (name: string) =>
  ApiParam({
    name,
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 1,
  });

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such customer, or no such address.',
  type: ApiErrorResponseDto,
});

const DELETED_DOCS = ApiConflictResponse({
  description: 'The customer was deleted; a deleted customer cannot change.',
  type: ApiErrorResponseDto,
});

const INVALID_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, or the address breaks a rule. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_CUSTOMERS)
@RequirePermission(Permission.ManageCustomers)
@Controller('admin/customers/:customerId/addresses')
@idParam(CUSTOMER_ID)
export class AdminCustomerAddressController {
  constructor(private readonly addresses: CustomerAddressAdminService) {}

  @Get()
  @ResponseMessage('Addresses')
  @ApiOperation({
    summary: "List a customer's addresses",
    description: `${ADMIN_NOTE} The address book, oldest first.`,
  })
  @ApiOkResponse({ type: AdminCustomerAddressListResponseDto })
  @NOT_FOUND_DOCS
  list(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
  ): Promise<AdminCustomerAddressDto[]> {
    return this.addresses.list(customerId);
  }

  @Get(':addressId')
  @ResponseMessage('Address')
  @ApiOperation({
    summary: "Get one of a customer's addresses",
    description: ADMIN_NOTE,
  })
  @idParam(ADDRESS_ID)
  @ApiOkResponse({ type: AdminCustomerAddressResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
  ): Promise<AdminCustomerAddressDto> {
    return this.addresses.get(customerId, addressId);
  }

  @Post()
  @ResponseMessage('Address added')
  @ApiOperation({
    summary: "Add an address to a customer's address book",
    description: `${ADMIN_NOTE} ${ADDRESS_RULES}`,
  })
  @ApiCreatedResponse({ type: AdminCustomerAddressResponseDto })
  @INVALID_DOCS
  @ApiConflictResponse({
    description: 'The address book is full, or the customer was deleted.',
    type: ApiErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  add(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Body() form: AdminCustomerAddressFormDto,
  ): Promise<AdminCustomerAddressDto> {
    return this.addresses.add(customerId, form);
  }

  @Put(':addressId')
  @ResponseMessage('Address saved')
  @ApiOperation({
    summary: "Replace one of a customer's addresses",
    description: `${ADMIN_NOTE} ${ADDRESS_RULES} Anything left out is cleared.`,
  })
  @idParam(ADDRESS_ID)
  @ApiOkResponse({ type: AdminCustomerAddressResponseDto })
  @INVALID_DOCS
  @DELETED_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
    @Body() form: AdminCustomerAddressFormDto,
  ): Promise<AdminCustomerAddressDto> {
    return this.addresses.update(customerId, addressId, form);
  }

  @Delete(':addressId')
  @ResponseMessage('Address deleted')
  @ApiOperation({
    summary: "Delete one of a customer's addresses",
    description: `${ADMIN_NOTE} Orders keep their own copy of the address.`,
  })
  @idParam(ADDRESS_ID)
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @DELETED_DOCS
  @NOT_FOUND_DOCS
  async remove(
    @Param(CUSTOMER_ID, ParsePositiveIntPipe) customerId: number,
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
  ): Promise<null> {
    await this.addresses.remove(customerId, addressId);
    return null;
  }
}
