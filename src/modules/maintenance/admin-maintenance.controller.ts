import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  DeletedGuestCartsDto,
  DeletedGuestCartsResponseDto,
  DeleteGuestCartsFormDto,
  SystemInfoDto,
  SystemInfoResponseDto,
} from './dto/admin-maintenance.dto.js';
import { MaintenanceService } from './maintenance.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageMaintenance` permission.';

@ApiTags(API_TAGS.ADMIN_MAINTENANCE)
@RequirePermission(Permission.ManageMaintenance)
@Controller('admin/maintenance')
export class AdminMaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Post('delete-guest-carts')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Guest carts deleted')
  @ApiOperation({
    summary: "Delete guests' old carts and wishlists",
    description: `${ADMIN_NOTE} Deletes the lines of guests' carts or wishlists (or both) not changed for \`olderThanDays\`, and with carts the coupon codes guests applied. Customers' lists are never touched. Guest lists expire by themselves 30 days after their last change.`,
  })
  @ApiOkResponse({ type: DeletedGuestCartsResponseDto })
  @ApiBadRequestResponse({
    description: 'The headers or the body are invalid.',
    type: ApiErrorResponseDto,
  })
  deleteGuestCarts(
    @Body() form: DeleteGuestCartsFormDto,
  ): Promise<DeletedGuestCartsDto> {
    return this.maintenance.deleteGuestCarts(
      form.olderThanDays,
      form.shoppingCartType,
    );
  }

  @Get('system-info')
  @ResponseMessage('System information')
  @ApiOperation({
    summary: 'Get system information',
    description: `${ADMIN_NOTE} Versions, the instance's uptime and memory, server time in UTC and Dhaka, MongoDB's version and collection sizes, and which optional features are set up. Never an address, a secret or a credential.`,
  })
  @ApiOkResponse({ type: SystemInfoResponseDto })
  @ApiServiceUnavailableResponse({
    description: 'The database is not connected.',
    type: ApiErrorResponseDto,
  })
  systemInfo(): Promise<SystemInfoDto> {
    return this.maintenance.systemInfo();
  }
}
