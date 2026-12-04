import {
  type ArgumentsHost,
  BadRequestException,
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { HttpAdapterHost } from '@nestjs/core';
import type { AppConfig } from '../../config/configuration.js';
import { MobileEnvelopeExceptionFilter } from './mobile-envelope-exception.filter.js';

describe('MobileEnvelopeExceptionFilter', () => {
  const reply = vi.fn<(res: unknown, body: unknown, status: number) => void>();
  const adapterHost = {
    httpAdapter: {
      reply,
      getRequestUrl: () => '/api/v1/customer/info',
      getRequestMethod: () => 'POST',
    },
  } as unknown as HttpAdapterHost;
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ArgumentsHost;
  const filter = (isProduction = false) =>
    new MobileEnvelopeExceptionFilter(adapterHost, {
      get: () => isProduction,
    } as unknown as ConfigService<AppConfig, true>);

  beforeEach(() => {
    reply.mockReset();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('puts field errors in ErrorList and keeps the status', () => {
    filter().catch(
      new BadRequestException(['Data.Email must be an email']),
      host,
    );

    expect(reply).toHaveBeenCalledWith(
      {},
      {
        Data: null,
        Message: 'Validation failed',
        ErrorList: ['Data.Email must be an email'],
      },
      400,
    );
  });

  it('uses explicit errors, or the message when there are none', () => {
    filter().catch(
      new ConflictException({
        message: 'Email is already registered',
        errors: ['Email is already registered to another customer'],
      }),
      host,
    );
    filter().catch(new UnauthorizedException('Invalid or expired token'), host);

    expect(reply.mock.calls.map(([, body, status]) => [body, status])).toEqual([
      [
        {
          Data: null,
          Message: 'Email is already registered',
          ErrorList: ['Email is already registered to another customer'],
        },
        409,
      ],
      [
        {
          Data: null,
          Message: 'Invalid or expired token',
          ErrorList: ['Invalid or expired token'],
        },
        401,
      ],
    ]);
  });

  it('hides unexpected error details in production', () => {
    filter(true).catch(new Error('database password is hunter2'), host);

    expect(reply).toHaveBeenCalledWith(
      {},
      {
        Data: null,
        Message: 'Internal server error',
        ErrorList: ['Internal server error'],
      },
      500,
    );
  });
});
