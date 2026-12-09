import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Environment } from '../../config/validation.schema.js';
import { DATABASE } from '../../database/database.constants.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const execute = vi.fn();

  let service: HealthService;

  beforeEach(async () => {
    execute.mockReset().mockResolvedValue({ rows: [{ '?column?': 1 }] });

    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: DATABASE, useValue: { execute } },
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

  it('reports a healthy application when PostgreSQL answers', async () => {
    await expect(service.check()).resolves.toEqual({
      application: 'Rs Stationers',
      environment: Environment.Test,
      database: 'connected',
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('throws 503 when the query fails', async () => {
    execute.mockRejectedValue(new Error('connection terminated'));

    await expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(service.check()).rejects.toMatchObject({
      status: 503,
      response: { errors: ['Database is disconnected'] },
    });
  });

  it('throws 503 when the database does not answer in time', async () => {
    vi.useFakeTimers();
    try {
      execute.mockReturnValue(new Promise(() => undefined));
      const result = service.check();
      const assertion = expect(result).rejects.toMatchObject({
        response: { errors: ['Database is disconnected'] },
      });
      await vi.advanceTimersByTimeAsync(3_001);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});
