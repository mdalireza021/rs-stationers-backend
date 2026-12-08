import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { AppConfig } from '../../config/configuration.js';
import { RetryLaterException } from '../exceptions/retry-later.exception.js';
import {
  AllExceptionsFilter,
  isStorefrontPath,
} from './all-exceptions.filter.js';

describe('AllExceptionsFilter', () => {
  const reply = vi.fn();
  const setHeader = vi.fn();
  let url = '/api/v1/admin/products?page=2';
  const adapterHost = {
    httpAdapter: {
      reply,
      setHeader,
      getRequestUrl: () => url,
      getRequestMethod: () => 'GET',
    },
  } as unknown as HttpAdapterHost;
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ArgumentsHost;

  const createFilter = (isProduction: boolean) =>
    new AllExceptionsFilter(adapterHost, {
      get: () => ({ isProduction, apiPrefix: 'api/v1' }),
    } as unknown as ConfigService<AppConfig, true>);

  beforeEach(() => {
    url = '/api/v1/admin/products?page=2';
    reply.mockReset();
    setHeader.mockReset();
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
        path: '/api/v1/admin/products',
      },
      400,
    );
  });

  it('answers in the mobile envelope on storefront paths', () => {
    url = '/api/v1/customer/login';
    const malformed = Object.assign(
      new SyntaxError("Expected property name or '}' in JSON at position 1"),
      { status: 400, expose: true },
    );
    createFilter(false).catch(malformed, host);

    expect(reply).toHaveBeenCalledWith(
      {},
      {
        Data: null,
        Message: "Expected property name or '}' in JSON at position 1",
        ErrorList: ["Expected property name or '}' in JSON at position 1"],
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

  it('tells how long to wait before retrying, in whole seconds', () => {
    createFilter(false).catch(
      new RetryLaterException('Too many attempts', 61.2, ['Wait a minute']),
      host,
    );

    expect(setHeader).toHaveBeenCalledWith({}, 'Retry-After', '62');
    expect(reply).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        message: 'Too many attempts',
        statusCode: 429,
        errors: ['Wait a minute'],
      }),
      429,
    );
  });

  it('sets no Retry-After on other errors', () => {
    createFilter(false).catch(new BadRequestException('Invalid id'), host);
    expect(setHeader).not.toHaveBeenCalled();
  });
});

describe('isStorefrontPath', () => {
  it.each([
    ['/api/v1/customer/login', true],
    ['/api/v1/shoppingcart', true],
    ['/api/v1/no-such-route', true],
    ['/api/v1/admin/orders', false],
    ['/api/v1/Admin/orders', false],
    ['/api/v1/internal/jobs/send-emails', false],
    ['/api/v1/health', false],
    ['/api/v1', false],
    ['/api/v1/', false],
    ['/api/docs', false],
    ['/favicon.ico', false],
  ])('%s: %s', (path, storefront) => {
    expect(isStorefrontPath(path, 'api/v1')).toBe(storefront);
  });
});
