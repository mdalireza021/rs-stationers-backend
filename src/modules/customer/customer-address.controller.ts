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
  UseFilters,
} from '@nestjs/common';
import { CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerAddressService } from './customer-address.service.js';
import {
  CustomerAddressListResponseDto,
  CustomerAddressRequestDto,
  CustomerAddressResponseDto,
} from './dto/customer-address.dto.js';

const ADDRESS_ID = 'addressId';

const ADDRESS_ID_PARAM = ApiParam({
  name: ADDRESS_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
  description: 'The address id (`Id`).',
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: "There is no such address in the customer's address book.",
  type: MobileErrorResponseDto,
});

const OWNER_NOTE =
  'Requires the `deviceId` header and a valid customer `Token`; addresses belong to the signed-in customer.';

const ADDRESS_RULES =
  '`FullName` and `DistrictId` are required, and `AreaId` too when the district has areas; the address settings decide about `Email`, `Phone`, `StreetAddress` and `ZipPostalCode` (see the flags of the model). Text is trimmed and blank text counts as missing. The district and area must be published, and the area must belong to the district. `AddressType` is 1 Home, 2 Office or 3 Other.';

const ADDRESS_EXAMPLE = {
  Data: {
    IsDefaultAddress: true,
    AddressType: 1,
    FullName: 'Jane Doe',
    Email: 'jane@example.com',
    Phone: '+8801700000000',
    CountryId: 19,
    DistrictId: 14,
    AreaId: 6,
    StreetAddress: 'House 12, Road 5',
    ZipPostalCode: '1216',
  },
};

const BAD_ADDRESS_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, or the address breaks a rule. `ErrorList` names each problem.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.CUSTOMER)
// No @Public(): the global authentication guard requires a valid Token.
@Can.Anyone()
@ApiClientHeaders('required', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('customer/addresses')
export class CustomerAddressController {
  constructor(private readonly addresses: CustomerAddressService) {}

  @Get()
  @ApiOperation({
    summary: 'List the address book',
    description: `${OWNER_NOTE} Returns the saved addresses as address models, oldest first, and how many the address book can hold (\`MaxAddresses\`).`,
  })
  @ApiOkResponse({
    description: 'The address book.',
    type: CustomerAddressListResponseDto,
  })
  list(
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerAddressListResponseDto> {
    return this.addresses.list(session);
  }

  @Get(':addressId')
  @ApiOperation({
    summary: 'Get an address',
    description: `${OWNER_NOTE} Returns one saved address, for example to fill in an edit form.`,
  })
  @ADDRESS_ID_PARAM
  @ApiOkResponse({
    description: 'The address.',
    type: CustomerAddressResponseDto,
  })
  @NOT_FOUND_DOCS
  get(
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerAddressResponseDto> {
    return this.addresses.get(session, addressId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add an address',
    description: `${OWNER_NOTE} ${ADDRESS_RULES} The address book holds at most \`MaxAddresses\` addresses. Returns the saved address with its \`Id\`.`,
  })
  @ApiBody({
    type: CustomerAddressRequestDto,
    examples: {
      address: { summary: 'Delivery address', value: ADDRESS_EXAMPLE },
    },
  })
  @ApiOkResponse({
    description: 'The address was added.',
    type: CustomerAddressResponseDto,
  })
  @BAD_ADDRESS_DOCS
  add(
    @Body() request: CustomerAddressRequestDto,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerAddressResponseDto> {
    return this.addresses.add(session, request);
  }

  @Put(':addressId')
  @ApiOperation({
    summary: 'Edit an address',
    description: `${OWNER_NOTE} Send the whole address. ${ADDRESS_RULES} Orders already placed keep the address they were placed with.`,
  })
  @ADDRESS_ID_PARAM
  @ApiBody({
    type: CustomerAddressRequestDto,
    examples: {
      address: { summary: 'Edited address', value: ADDRESS_EXAMPLE },
    },
  })
  @ApiOkResponse({
    description: 'The address was saved.',
    type: CustomerAddressResponseDto,
  })
  @BAD_ADDRESS_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
    @Body() request: CustomerAddressRequestDto,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerAddressResponseDto> {
    return this.addresses.update(session, addressId, request);
  }

  @Delete(':addressId')
  @ApiOperation({
    summary: 'Delete an address',
    description: `${OWNER_NOTE} Orders already placed keep the address they were placed with. Returns the rest of the address book.`,
  })
  @ADDRESS_ID_PARAM
  @ApiOkResponse({
    description: 'The address book without the address.',
    type: CustomerAddressListResponseDto,
  })
  @NOT_FOUND_DOCS
  remove(
    @Param(ADDRESS_ID, ParsePositiveIntPipe) addressId: number,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<CustomerAddressListResponseDto> {
    return this.addresses.remove(session, addressId);
  }
}
