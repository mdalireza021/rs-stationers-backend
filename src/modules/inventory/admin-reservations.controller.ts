import { CurrentUser } from '@nestjs/authentication';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import {
  ADMIN_NOTE,
  badRequestDocs,
  conflictDocs,
  idParam,
  notFoundDocs,
} from '../attributes/admin-docs.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ReservationDto,
  ReservationPageDto,
  ReservationPageResponseDto,
  ReservationQueryDto,
  ReservationResponseDto,
} from './dto/reservation.dto.js';
import { ReservationsService } from './reservations.service.js';

const ID = 'reservationId';
const NOT_FOUND = '`RESERVATION_NOT_FOUND`.';

@ApiTags(API_TAGS.ADMIN_INVENTORY)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/catalog/reservations')
export class AdminReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Get()
  @ResponseMessage('Reservations')
  @ApiOperation({ summary: 'Stock reservations', description: ADMIN_NOTE })
  @ApiOkResponse({ type: ReservationPageResponseDto })
  @badRequestDocs
  list(@Query() query: ReservationQueryDto): Promise<ReservationPageDto> {
    return this.reservations.page(
      query.status,
      query.pageNumber,
      query.pageSize,
    );
  }

  @Get(':reservationId')
  @ResponseMessage('Reservation')
  @ApiOperation({ summary: 'Get a reservation', description: ADMIN_NOTE })
  @idParam(ID)
  @ApiOkResponse({ type: ReservationResponseDto })
  @notFoundDocs(NOT_FOUND)
  get(@Param(ID, ParsePositiveIntPipe) id: number): Promise<ReservationDto> {
    return this.reservations.getByCode(id);
  }

  @Post(':reservationId/release')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Reservation released')
  @ApiOperation({
    summary: 'Release held stock',
    description: `${ADMIN_NOTE} Releasing again changes nothing.`,
  })
  @idParam(ID)
  @ApiOkResponse({ type: ReservationResponseDto })
  @notFoundDocs(NOT_FOUND)
  @conflictDocs('`RESERVATION_CLOSED`: it was already dispatched.')
  release(
    @CurrentUser() admin: AuthenticatedCustomer,
    @Param(ID, ParsePositiveIntPipe) id: number,
  ): Promise<ReservationDto> {
    return this.reservations.releaseByCode(id, admin.customerId);
  }
}
