import { applyDecorators, UseFilters } from '@nestjs/common';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import {
  API_TAGS,
  DEFAULT_SUCCESS_MESSAGE,
} from '../../shared/constants/app.constants.js';

export const OPEN_TO_ALL =
  'Open to guests and signed-in customers. Requires the `deviceId` header; a `Token` header, if sent, must be valid.';

/** What every storefront controller has: guests welcome, mobile envelope. */
export const StorefrontController = () =>
  applyDecorators(
    ApiTags(API_TAGS.STOREFRONT),
    Authenticate({ optional: true }),
    Can.Anyone(),
    ApiClientHeaders('optional', MobileErrorResponseDto),
    SkipResponseWrap(),
    UseFilters(MobileEnvelopeExceptionFilter),
  );

export const badQueryDocs = ApiBadRequestResponse({
  description: 'The `deviceId` header or the request is invalid.',
  type: MobileErrorResponseDto,
});

export const notFound = (description: string) =>
  ApiNotFoundResponse({ description, type: MobileErrorResponseDto });

export const respond = <T>(data: T) => ({
  Data: data,
  Message: DEFAULT_SUCCESS_MESSAGE,
  ErrorList: [''],
});
