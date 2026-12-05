import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import {
  TopicDetailsResponseDto,
  TopicMenuResponseDto,
} from './dto/topic.dto.js';
import { TopicService } from './topic.service.js';

const NOTE = 'Requires the `deviceId` header; no `Token` is needed.';

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such topic, or it is not published.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.TOPICS)
// The same for everyone: no Token is needed or checked.
@Public()
@ApiSecurity(SECURITY_SCHEMES.DEVICE_ID)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@ApiBadRequestResponse({
  description: 'The `deviceId` header is missing or invalid.',
  type: MobileErrorResponseDto,
})
@Controller('topics')
export class TopicController {
  constructor(private readonly topics: TopicService) {}

  @Get()
  @ApiOperation({
    summary: 'List the topics of the menus',
    description: `${NOTE} The published topics in the footer or the top menu, in display order, without their bodies. The site shows each at \`/page/<SeName>\`.`,
  })
  @ApiOkResponse({ type: TopicMenuResponseDto })
  menu(): Promise<TopicMenuResponseDto> {
    return this.topics.menu();
  }

  @Get('sename/:seName')
  @ApiOperation({
    summary: 'Get a topic by its seName',
    description: `${NOTE} For the site's \`/page/<seName>\` pages.`,
  })
  @ApiParam({ name: 'seName', example: 'about-us' })
  @ApiOkResponse({ type: TopicDetailsResponseDto })
  @NOT_FOUND_DOCS
  bySeName(@Param('seName') seName: string): Promise<TopicDetailsResponseDto> {
    return this.topics.bySeName(seName);
  }

  @Get(':systemName')
  @ApiOperation({
    summary: 'Get a topic by its system name',
    description: `${NOTE} For pages the apps link by name, such as \`AboutUs\`, \`PrivacyInfo\`, \`ConditionsOfUse\`, \`ShippingInfo\` and \`ReturnPolicy\`. Case does not matter.`,
  })
  @ApiParam({ name: 'systemName', example: 'AboutUs' })
  @ApiOkResponse({ type: TopicDetailsResponseDto })
  @NOT_FOUND_DOCS
  bySystemName(
    @Param('systemName') systemName: string,
  ): Promise<TopicDetailsResponseDto> {
    return this.topics.bySystemName(systemName);
  }
}
