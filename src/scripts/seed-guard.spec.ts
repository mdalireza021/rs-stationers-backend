import {
  isLocalPostgresUrl,
  postgresHost,
  type SeedTarget,
  seedRefusal,
} from './seed-guard.js';

describe('postgresHost', () => {
  it('names the host without credentials, port or options', () => {
    expect(
      postgresHost(
        'postgresql://admin:p%40ss@db1.example.com:5432/rs?sslmode=require',
      ),
    ).toBe('db1.example.com');
    expect(postgresHost('postgres://[::1]:5432/rs')).toBe('[::1]');
    expect(postgresHost('postgresql://localhost/rs')).toBe('localhost');
    expect(postgresHost('postgresql:///rs?host=/var/run/postgresql')).toBe(
      '/var/run/postgresql',
    );
  });

  it('is null for what is not a PostgreSQL address', () => {
    expect(postgresHost('mongodb://localhost/rs')).toBeNull();
    expect(postgresHost('not a url')).toBeNull();
  });
});

describe('isLocalPostgresUrl', () => {
  it.each([
    'postgresql://localhost:5432/rs_stationers',
    'postgresql://user:secret@127.0.0.1:5432/rs',
    'postgres://user:secret@[::1]:5432/rs',
    'postgresql://pg.localhost/rs',
    'postgresql:///rs?host=/var/run/postgresql',
  ])('takes %s as this machine', (url) => {
    expect(isLocalPostgresUrl(url)).toBe(true);
  });

  it.each([
    'postgresql://user:pw@ep-cool-123-pooler.c-2.ap-southeast-1.aws.neon.tech/rs?sslmode=require',
    'postgresql://db.example.com:5432/rs',
    // Credentials that name a local host do not make the server local.
    'postgresql://localhost:pw@db.example.com/rs',
    'postgresql://postgres:5432/rs',
    'mongodb://localhost/rs',
  ])('takes %s as another machine', (url) => {
    expect(isLocalPostgresUrl(url)).toBe(false);
  });
});

describe('seedRefusal', () => {
  const local: SeedTarget = {
    isProduction: false,
    vercelEnv: null,
    databaseUrl: 'postgresql://localhost:5432/rs_stationers',
    hasOrders: false,
  };
  const noFlags = { force: false, allowRemote: false };
  const allFlags = { force: true, allowRemote: true };

  it('lets a local development database be seeded', () => {
    expect(seedRefusal(local, noFlags)).toBeNull();
  });

  it('always refuses a database with orders', () => {
    expect(seedRefusal({ ...local, hasOrders: true }, allFlags)).toMatch(
      /^Refusing to seed a database that has orders/,
    );
  });

  it('refuses production without --force', () => {
    expect(seedRefusal({ ...local, isProduction: true }, noFlags)).toMatch(
      /production database \(NODE_ENV=production\).*--force/,
    );
    expect(seedRefusal({ ...local, vercelEnv: 'production' }, noFlags)).toMatch(
      /production database \(VERCEL_ENV=production\)/,
    );
    expect(
      seedRefusal(
        { ...local, isProduction: true },
        { force: true, allowRemote: false },
      ),
    ).toBeNull();
    expect(seedRefusal({ ...local, vercelEnv: 'preview' }, noFlags)).toBeNull();
  });

  it('refuses another machine without --allow-remote, naming only its host', () => {
    const neon = {
      ...local,
      databaseUrl: 'postgresql://user:s3cret@ep-x-pooler.neon.tech/rs',
    };
    const refusal = seedRefusal(neon, noFlags);
    expect(refusal).toMatch(
      /not on this machine \(ep-x-pooler\.neon\.tech\).*--allow-remote/,
    );
    expect(refusal).not.toMatch(/s3cret/);
    expect(seedRefusal(neon, { force: false, allowRemote: true })).toBeNull();
    // Production on a remote server needs both flags.
    expect(
      seedRefusal(
        { ...neon, isProduction: true },
        { force: true, allowRemote: false },
      ),
    ).toMatch(/--allow-remote/);
  });
});
