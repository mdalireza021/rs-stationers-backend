import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  StoreSettingsDto,
  StoreSettingsResponseDto,
} from './dto/store-settings.dto.js';
import {
  AddressSettingsDto,
  AddressSettingsResponseDto,
} from './dto/address-settings.dto.js';
import {
  PushSettingsDto,
  PushSettingsResponseDto,
} from './dto/push-settings.dto.js';
import {
  StorefrontSettingsDto,
  StorefrontSettingsResponseDto,
} from './dto/storefront-settings.dto.js';
import { SettingsService } from './settings.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageSettings` permission.';
const REPLACE_NOTE =
  'Send every setting of the group; settings of other groups stay as they are. The change applies to the next request on every server. Returns the saved settings.';
const INVALID_DOCS = {
  description:
    'The `deviceId` header is missing or invalid, or the body failed validation. `errors` names each problem.',
  type: ApiErrorResponseDto,
};

@ApiTags(API_TAGS.ADMIN_SETTINGS)
@RequirePermission(Permission.ManageSettings)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ResponseMessage('Store settings')
  @ApiOperation({
    summary: 'Get store settings',
    description: `${ADMIN_NOTE} Returns every store setting; settings never saved have their default values.`,
  })
  @ApiOkResponse({
    description: 'The store settings in effect.',
    type: StoreSettingsResponseDto,
  })
  get(): Promise<StoreSettingsDto> {
    return this.settingsService.getStoreSettings();
  }

  @Put()
  @ResponseMessage('Store settings saved')
  @ApiOperation({
    summary: 'Replace store settings',
    description: `${ADMIN_NOTE} ${REPLACE_NOTE}`,
  })
  @ApiOkResponse({
    description: 'The saved store settings.',
    type: StoreSettingsResponseDto,
  })
  @ApiBadRequestResponse(INVALID_DOCS)
  update(@Body() settings: StoreSettingsDto): Promise<StoreSettingsDto> {
    return this.settingsService.updateStoreSettings(settings);
  }

  @Get('storefront')
  @ResponseMessage('Storefront settings')
  @ApiOperation({
    summary: 'Get storefront settings',
    description: `${ADMIN_NOTE} Whether the cart and the wishlist are on, the return policy on product pages, and whether the store is closed. Settings never saved have their default values.`,
  })
  @ApiOkResponse({
    description: 'The storefront settings in effect.',
    type: StorefrontSettingsResponseDto,
  })
  getStorefront(): Promise<StorefrontSettingsDto> {
    return this.settingsService.getStorefrontSettings();
  }

  @Put('storefront')
  @ResponseMessage('Storefront settings saved')
  @ApiOperation({
    summary: 'Replace storefront settings',
    description: `${ADMIN_NOTE} ${REPLACE_NOTE}`,
  })
  @ApiOkResponse({
    description: 'The saved storefront settings.',
    type: StorefrontSettingsResponseDto,
  })
  @ApiBadRequestResponse(INVALID_DOCS)
  updateStorefront(
    @Body() settings: StorefrontSettingsDto,
  ): Promise<StorefrontSettingsDto> {
    return this.settingsService.updateStorefrontSettings(settings);
  }

  @Get('address')
  @ResponseMessage('Address settings')
  @ApiOperation({
    summary: 'Get address settings',
    description: `${ADMIN_NOTE} Which address fields are shown and required, and how many addresses a customer can keep. Settings never saved have their default values.`,
  })
  @ApiOkResponse({
    description: 'The address settings in effect.',
    type: AddressSettingsResponseDto,
  })
  getAddress(): Promise<AddressSettingsDto> {
    return this.settingsService.getAddressSettings();
  }

  @Put('address')
  @ResponseMessage('Address settings saved')
  @ApiOperation({
    summary: 'Replace address settings',
    description: `${ADMIN_NOTE} ${REPLACE_NOTE} A field that is not shown is never required and is not saved. Lowering the limit keeps existing addresses.`,
  })
  @ApiOkResponse({
    description: 'The saved address settings.',
    type: AddressSettingsResponseDto,
  })
  @ApiBadRequestResponse(INVALID_DOCS)
  updateAddress(
    @Body() settings: AddressSettingsDto,
  ): Promise<AddressSettingsDto> {
    return this.settingsService.updateAddressSettings(settings);
  }

  @Get('push')
  @ResponseMessage('Push settings')
  @ApiOperation({
    summary: 'Get push settings',
    description: `${ADMIN_NOTE} Whether push notifications are on. Never saved, they are off.`,
  })
  @ApiOkResponse({
    description: 'The push settings in effect.',
    type: PushSettingsResponseDto,
  })
  getPush(): Promise<PushSettingsDto> {
    return this.settingsService.getPushSettings();
  }

  @Put('push')
  @ResponseMessage('Push settings saved')
  @ApiOperation({
    summary: 'Replace push settings',
    description: `${ADMIN_NOTE} ${REPLACE_NOTE} Off, no push is sent at all.`,
  })
  @ApiOkResponse({
    description: 'The saved push settings.',
    type: PushSettingsResponseDto,
  })
  @ApiBadRequestResponse(INVALID_DOCS)
  updatePush(@Body() settings: PushSettingsDto): Promise<PushSettingsDto> {
    return this.settingsService.updatePushSettings(settings);
  }
}
