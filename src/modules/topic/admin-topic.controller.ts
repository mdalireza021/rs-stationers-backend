import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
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
import {
  AdminTopicDto,
  AdminTopicListQueryDto,
  AdminTopicPageDto,
  AdminTopicPageResponseDto,
  AdminTopicResponseDto,
  TopicFormDto,
} from './dto/admin-topic.dto.js';
import { TopicAdminService } from './topic-admin.service.js';

const TOPIC_ID = 'topicId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageContent` permission.';

const TOPIC_ID_PARAM = ApiParam({
  name: TOPIC_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such topic.',
  type: ApiErrorResponseDto,
});

const WRITE_DOCS = applyDecorators(
  ApiBadRequestResponse({
    description:
      'The headers or the body are invalid, or the seName has no letter or digit. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  }),
  ApiConflictResponse({
    description:
      'Another topic has the system name (ignoring case) or the seName, or the system name of a system topic would change.',
    type: ApiErrorResponseDto,
  }),
);

@ApiTags(API_TAGS.ADMIN_TOPICS)
@RequirePermission(Permission.ManageContent)
@Controller('admin/topics')
export class AdminTopicController {
  constructor(private readonly topics: TopicAdminService) {}

  @Get()
  @ResponseMessage('Topics')
  @ApiOperation({
    summary: 'List topics',
    description: `${ADMIN_NOTE} A page of topics, published or not, in display order then by title, without their bodies. Filter by part of the system name or title, or by published state.`,
  })
  @ApiOkResponse({ type: AdminTopicPageResponseDto })
  list(@Query() query: AdminTopicListQueryDto): Promise<AdminTopicPageDto> {
    return this.topics.list(query);
  }

  @Get(':topicId')
  @ResponseMessage('Topic')
  @ApiOperation({ summary: 'Get a topic', description: ADMIN_NOTE })
  @TOPIC_ID_PARAM
  @ApiOkResponse({ type: AdminTopicResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(TOPIC_ID, ParsePositiveIntPipe) topicId: number,
  ): Promise<AdminTopicDto> {
    return this.topics.get(topicId);
  }

  @Post()
  @ResponseMessage('Topic created')
  @ApiOperation({
    summary: 'Create a topic',
    description: `${ADMIN_NOTE} The body is sanitized. Without a seName, one is made from the title.`,
  })
  @ApiCreatedResponse({ type: AdminTopicResponseDto })
  @WRITE_DOCS
  create(@Body() form: TopicFormDto): Promise<AdminTopicDto> {
    return this.topics.create(form);
  }

  @Put(':topicId')
  @ResponseMessage('Topic saved')
  @ApiOperation({
    summary: 'Replace a topic',
    description: `${ADMIN_NOTE} Anything left out takes its default, but the seName: without one, the topic keeps its own, so its URL stays. A system topic keeps its system name.`,
  })
  @TOPIC_ID_PARAM
  @ApiOkResponse({ type: AdminTopicResponseDto })
  @WRITE_DOCS
  @NOT_FOUND_DOCS
  update(
    @Param(TOPIC_ID, ParsePositiveIntPipe) topicId: number,
    @Body() form: TopicFormDto,
  ): Promise<AdminTopicDto> {
    return this.topics.update(topicId, form);
  }

  @Delete(':topicId')
  @ResponseMessage('Topic deleted')
  @ApiOperation({
    summary: 'Delete a topic',
    description: `${ADMIN_NOTE} System topics cannot be deleted; unpublish them instead.`,
  })
  @TOPIC_ID_PARAM
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @NOT_FOUND_DOCS
  @ApiConflictResponse({
    description: 'The topic is a system topic.',
    type: ApiErrorResponseDto,
  })
  async delete(
    @Param(TOPIC_ID, ParsePositiveIntPipe) topicId: number,
  ): Promise<null> {
    await this.topics.delete(topicId);
    return null;
  }
}
