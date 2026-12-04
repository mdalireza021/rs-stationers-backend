import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Environment } from '../../config/validation.schema.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const command = vi.fn();
  const connection = { readyState: 1, db: { command } };

  let service: HealthService;

  beforeEach(async () => {
    connection.readyState = 1;
    command.mockReset().mockResolvedValue({ ok: 1 });

    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: getConnectionToken(), useValue: connection },
        {
          provide: ConfigService,
          useValue: {
            get: () => ({ name: 'Rs Stationers', env: Environment.Test }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(HealthService);
  });

  it('reports a healthy application when MongoDB answers a ping', async () => {
    await expect(service.check()).resolves.toEqual({
      application: 'Rs Stationers',
      environment: Environment.Test,
      database: 'connected',
    });
    expect(command).toHaveBeenCalledWith({ ping: 1 });
  });

  it('throws 503 when the connection is not open', async () => {
    connection.readyState = 0;

    await expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(command).not.toHaveBeenCalled();
  });

  it('throws 503 when the ping fails', async () => {
    command.mockRejectedValue(new Error('server selection timed out'));

    await expect(service.check()).rejects.toMatchObject({
      status: 503,
      response: { errors: ['Database is disconnected'] },
    });
  });
});
