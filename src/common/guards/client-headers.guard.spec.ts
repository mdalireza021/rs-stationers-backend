import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithClientInfo } from '../interfaces/client-info.interface.js';
import { ClientHeadersGuard } from './client-headers.guard.js';

describe('ClientHeadersGuard', () => {
  const getAllAndOverride = vi.fn<() => boolean | undefined>();
  const guard = new ClientHeadersGuard({
    getAllAndOverride,
  } as unknown as Reflector);

  const run = (
    headers: Record<string, string | string[]>,
  ): RequestWithClientInfo => {
    const request = { headers } as unknown as RequestWithClientInfo;
    const context = {
      getType: () => 'http',
      getHandler: () => run,
      getClass: () => ClientHeadersGuard,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    expect(guard.canActivate(context)).toBe(true);
    return request;
  };

  beforeEach(() => {
    getAllAndOverride.mockReset().mockReturnValue(undefined);
  });

  it('records the device and identifies the Flutter app', () => {
    const request = run({
      deviceid: ' re3324terewq2121 ',
      'user-agent': 'rsstationers.flutter/v1',
    });

    expect(request.clientInfo).toEqual({
      deviceId: 're3324terewq2121',
      userAgent: 'rsstationers.flutter/v1',
      isMobileApp: true,
    });
  });

  it('treats other user agents as non-app clients', () => {
    const request = run({ deviceid: 'web-123', 'user-agent': 'Mozilla/5.0' });

    expect(request.clientInfo).toMatchObject({
      userAgent: 'Mozilla/5.0',
      isMobileApp: false,
    });
  });

  it.each([
    ['missing', {}, 'deviceId header is required'],
    ['blank', { deviceid: '   ' }, 'deviceId header is required'],
    ['malformed', { deviceid: 'abc def' }, 'deviceId header must be'],
    ['too long', { deviceid: 'a'.repeat(129) }, 'deviceId header must be'],
    ['repeated', { deviceid: ['a', 'b'] }, 'deviceId header is required'],
  ])('rejects a %s deviceId with 400', (_case, headers, error) => {
    expect(() => run(headers)).toThrow(BadRequestException);

    try {
      run(headers);
    } catch (exception) {
      expect((exception as BadRequestException).getResponse()).toMatchObject({
        message: 'Invalid request headers',
        errors: [expect.stringContaining(error) as unknown],
      });
    }
  });

  it('lets @SkipDeviceId() routes through without a deviceId', () => {
    getAllAndOverride.mockReturnValue(true);

    expect(run({ deviceid: 'not valid!' }).clientInfo).toEqual({
      deviceId: null,
      userAgent: null,
      isMobileApp: false,
    });
  });
});
