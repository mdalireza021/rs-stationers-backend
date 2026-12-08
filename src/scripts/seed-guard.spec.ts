import {
  isLocalMongoUri,
  mongoHosts,
  type SeedTarget,
  seedRefusal,
} from './seed-guard.js';

describe('mongoHosts', () => {
  it('lists the hosts without credentials, ports or options', () => {
    expect(
      mongoHosts(
        'mongodb://admin:p%40ss@db1.example.com:27017,db2.example.com/rs?replicaSet=rs0',
      ),
    ).toEqual(['db1.example.com', 'db2.example.com']);
    expect(mongoHosts('mongodb://[::1]:27017/rs')).toEqual(['::1']);
    expect(mongoHosts('mongodb://localhost')).toEqual(['localhost']);
    expect(
      mongoHosts('mongodb+srv://user:pass@cluster0.example.mongodb.net/rs'),
    ).toBeNull();
  });
});

describe('isLocalMongoUri', () => {
  it.each([
    'mongodb://localhost:27017/rs_stationers',
    'mongodb://127.0.0.1:27017,127.0.0.1:27018/rs?replicaSet=rs0',
    'mongodb://user:secret@[::1]:27017/rs',
    'mongodb://mongo.localhost/rs',
    'mongodb://%2Ftmp%2Fmongodb-27017.sock/rs',
  ])('takes %s as this machine', (uri) => {
    expect(isLocalMongoUri(uri)).toBe(true);
  });

  it.each([
    'mongodb+srv://user:pass@cluster0.example.mongodb.net/rs',
    'mongodb://db.example.com:27017/rs',
    'mongodb://localhost:27017,db.example.com:27017/rs',
    // Credentials that name a local host do not make the server local.
    'mongodb://localhost:pw@db.example.com/rs',
    'mongodb://mongo:27017/rs',
  ])('takes %s as another machine', (uri) => {
    expect(isLocalMongoUri(uri)).toBe(false);
  });
});

describe('seedRefusal', () => {
  const local: SeedTarget = {
    isProduction: false,
    vercelEnv: null,
    mongoUri: 'mongodb://localhost:27017/rs_stationers',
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

  it('refuses another machine without --allow-remote, naming only its hosts', () => {
    const atlas = {
      ...local,
      mongoUri: 'mongodb+srv://user:s3cret@cluster0.example.mongodb.net/rs',
    };
    const refusal = seedRefusal(atlas, noFlags);
    expect(refusal).toMatch(/a mongodb\+srv:\/\/ cluster.*--allow-remote/);
    expect(refusal).not.toMatch(/s3cret/);
    expect(
      seedRefusal(
        { ...local, mongoUri: 'mongodb://user:s3cret@db.example.com/rs' },
        noFlags,
      ),
    ).toMatch(/not on this machine \(db\.example\.com\)/);
    expect(seedRefusal(atlas, { force: false, allowRemote: true })).toBeNull();
    // Production on a remote cluster needs both flags.
    expect(
      seedRefusal(
        { ...atlas, isProduction: true },
        { force: true, allowRemote: false },
      ),
    ).toMatch(/--allow-remote/);
  });
});
