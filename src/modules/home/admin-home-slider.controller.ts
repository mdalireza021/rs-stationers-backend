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
import {
  AdminHomeSliderDto,
  AdminHomeSliderListResponseDto,
  AdminHomeSliderResponseDto,
  HomeSliderFormDto,
} from './dto/admin-home-slider.dto.js';
import { HomeSliderAdminService } from './home-slider-admin.service.js';

const SLIDER_ID = 'sliderId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageContent` permission.';

const SLIDE_RULES =
  'A Product, Category, Manufacturer or Topic link needs `entityId`, which must exist (published or not; a hidden one hides the slide), and no `url`; a Url link needs `url` and no `entityId`; None needs neither. `endDate` must be after `startDate`.';

const SLIDER_ID_PARAM = ApiParam({
  name: SLIDER_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such slide.',
  type: ApiErrorResponseDto,
});

const INVALID_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, the link does not fit its type, its item does not exist, or the dates are in the wrong order. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_HOME_SLIDERS)
@RequirePermission(Permission.ManageContent)
@Controller('admin/home-sliders')
export class AdminHomeSliderController {
  constructor(private readonly sliders: HomeSliderAdminService) {}

  @Get()
  @ResponseMessage('Slides')
  @ApiOperation({
    summary: 'List the slides',
    description: `${ADMIN_NOTE} Every slide, published or not, in display order.`,
  })
  @ApiOkResponse({ type: AdminHomeSliderListResponseDto })
  list(): Promise<AdminHomeSliderDto[]> {
    return this.sliders.list();
  }

  @Get(':sliderId')
  @ResponseMessage('Slide')
  @ApiOperation({ summary: 'Get a slide', description: ADMIN_NOTE })
  @SLIDER_ID_PARAM
  @ApiOkResponse({ type: AdminHomeSliderResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(SLIDER_ID, ParsePositiveIntPipe) sliderId: number,
  ): Promise<AdminHomeSliderDto> {
    return this.sliders.get(sliderId);
  }

  @Post()
  @ResponseMessage('Slide created')
  @ApiOperation({
    summary: 'Create a slide',
    description: `${ADMIN_NOTE} ${SLIDE_RULES}`,
  })
  @ApiCreatedResponse({ type: AdminHomeSliderResponseDto })
  @INVALID_DOCS
  create(@Body() form: HomeSliderFormDto): Promise<AdminHomeSliderDto> {
    return this.sliders.create(form);
  }

  @Put(':sliderId')
  @ResponseMessage('Slide saved')
  @ApiOperation({
    summary: 'Replace a slide',
    description: `${ADMIN_NOTE} Anything left out takes its default. ${SLIDE_RULES}`,
  })
  @SLIDER_ID_PARAM
  @ApiOkResponse({ type: AdminHomeSliderResponseDto })
  @INVALID_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(SLIDER_ID, ParsePositiveIntPipe) sliderId: number,
    @Body() form: HomeSliderFormDto,
  ): Promise<AdminHomeSliderDto> {
    return this.sliders.update(sliderId, form);
  }

  @Delete(':sliderId')
  @ResponseMessage('Slide deleted')
  @ApiOperation({ summary: 'Delete a slide', description: ADMIN_NOTE })
  @SLIDER_ID_PARAM
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @NOT_FOUND_DOCS
  async delete(
    @Param(SLIDER_ID, ParsePositiveIntPipe) sliderId: number,
  ): Promise<null> {
    await this.sliders.delete(sliderId);
    return null;
  }
}
