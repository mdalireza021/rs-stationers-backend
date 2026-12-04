import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { AppConfig } from '../../config/configuration.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

describe('AllExceptionsFilter', () => {
  const reply = vi.fn();
  const adapterHost = {
    httpAdapter: {
      reply,
      getRequestUrl: () => '/api/v1/products?page=2',
      getRequestMethod: () => 'GET',
    },
  } as unknown as HttpAdapterHost;
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ArgumentsHost;

  const createFilter = (isProduction: boolean) =>
    new AllExceptionsFilter(adapterHost, {
      get: () => isProduction,
    } as unknown as ConfigService<AppConfig, true>);

  beforeEach(() => {
    reply.mockReset();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('formats HttpExceptions with their status and a query-free path', () => {
    createFilter(false).catch(new BadRequestException('Invalid id'), host);

    expect(reply).toHaveBeenCalledWith(
      {},
      {
        success: false,
        message: 'Invalid id',
        statusCode: 400,
        timestamp: expect.any(String) as unknown,
        path: '/api/v1/products',
      },
      400,
    );
  });

  it('hides unexpected error details in production', () => {
    createFilter(true).catch(new Error('secret connection detail'), host);

    const [, body, status] = reply.mock.calls[0] as [unknown, unknown, number];
    expect(status).toBe(500);
    expect(body).toMatchObject({ message: 'Internal server error' });
  });

  it('shows unexpected error messages outside production', () => {
    createFilter(false).catch(new Error('Cast to ObjectId failed'), host);

    const [, body] = reply.mock.calls[0] as [unknown, unknown];
    expect(body).toMatchObject({
      statusCode: 500,
      message: 'Cast to ObjectId failed',
    });
  });
});
