#!/usr/bin/env node
// Round-trip self-test of the backup and restore workers against a local
// PostgreSQL (never Neon): creates two scratch databases, migrates the first,
// backs it up with backup.sh, restores into the second with restore.sh, and
// checks the data, the worker reports, and the refusal paths.
//
//   SELFTEST_ADMIN_URL=postgresql://postgres@127.0.0.1:5432/postgres \
//     node scripts/system-db/selftest.mjs
//
// Needs `npm run build` (for the migrations) and pg_dump/pg_restore/psql of a
// PostgreSQL major version at least that of the server on PATH.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import pg from 'pg';

const admin = process.env.SELFTEST_ADMIN_URL;
assert(admin, 'Set SELFTEST_ADMIN_URL to a local PostgreSQL admin URL');
const adminUrl = new URL(admin);
assert(
  ['127.0.0.1', 'localhost', '::1'].includes(adminUrl.hostname),
  'The self-test only runs against a local server',
);

const root = join(fileURLToPath(import.meta.url), '..', '..', '..');
const scripts = join(root, 'scripts', 'system-db');
const SECRET = 'selftest-worker-secret-0123456789abcdef';
const suffix = randomUUID().slice(0, 8);
const names = { src: `st_src_${suffix}`, dst: `st_dst_${suffix}` };
const urlOf = (db) => {
  const u = new URL(admin);
  u.pathname = `/${db}`;
  return u.toString();
};

const reports = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const match = /\/jobs\/(\d+)\/report$/.exec(req.url);
    const parsed = JSON.parse(body);
    const expected = createHmac('sha256', SECRET)
      .update(`${match?.[1]}:${parsed.kind}`)
      .digest('hex');
    const ok = req.headers.authorization === `Bearer ${expected}`;
    reports.push({ ok, ...parsed });
    res.writeHead(ok ? 200 : 401).end('{}');
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const store = mkdtempSync(join(tmpdir(), 'rs-selftest-'));
// Asynchronous on purpose: the scripts report to the HTTP server above, which a
// blocking spawn would starve.
const run = (script, env) =>
  new Promise((resolve) => {
    const child = spawn('bash', [join(scripts, script)], {
      env: {
        ...process.env,
        SYSTEM_WORKER_SECRET: SECRET,
        STORAGE_DRIVER: 'dir',
        STORAGE_DIR: store,
        ...env,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
const common = (jobId, key) => ({
  JOB_ID: String(jobId),
  BACKUP_ID: '1',
  OBJECT_KEY: key,
  CALLBACK_URL: `http://127.0.0.1:${port}/api/v1/internal/system/jobs/${jobId}/report`,
});
const query = async (db, sql) => {
  const client = new pg.Client({ connectionString: urlOf(db) });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
};

const main = new pg.Client({ connectionString: admin });
await main.connect();
let failed = null;
try {
  for (const db of Object.values(names))
    await main.query(`create database "${db}"`);
  for (const db of Object.values(names)) {
    execFileSync('node', ['dist/scripts/migrate.js'], {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: urlOf(db),
        DATABASE_URL_UNPOOLED: urlOf(db),
      },
      stdio: 'pipe',
    });
  }
  await query(
    names.src,
    "insert into counters (name, seq) values ('selftest', 42)",
  );
  await query(
    names.dst,
    "insert into counters (name, seq) values ('only-in-target', 7)",
  );

  const key = `backups/2026/${randomUUID()}.dump`;
  const srcEnv = { DATABASE_URL_UNPOOLED: urlOf(names.src) };

  // 1. Backup
  const backup = await run('backup.sh', { ...common(1, key), ...srcEnv });
  assert.equal(backup.status, 0, backup.stderr + backup.stdout);
  const done = reports.find(
    (r) => r.kind === 'backup' && r.status === 'COMPLETED',
  );
  assert(done, 'the backup reported COMPLETED');
  const file = readFileSync(join(store, key));
  assert.equal(file.subarray(0, 5).toString(), 'PGDMP');
  assert.equal(
    done.sha256,
    createHash('sha256').update(file).digest('hex'),
    'reported checksum is the file checksum',
  );
  assert.equal(done.sizeBytes, file.length);
  assert(/^\d+\.\d+/.test(done.pgVersion), 'server version reported');
  assert(
    reports.every((r) => r.ok),
    'every report carried a valid per-job token',
  );
  console.log(
    `ok  backup: ${file.length} bytes, sha256 ${done.sha256.slice(0, 12)}…, PostgreSQL ${done.pgVersion}`,
  );

  // 2. Refusals that must not touch the target
  const dstEnv = {
    DATABASE_URL_UNPOOLED: urlOf(names.dst),
    DEV_DB_HOST: '127.0.0.1',
    EXPECTED_SHA256: done.sha256,
  };
  const wrongHost = await run('restore.sh', {
    ...common(2, key),
    ...dstEnv,
    DEV_DB_HOST: 'ep-production.neon.tech',
  });
  assert.notEqual(wrongHost.status, 0);
  assert.match(wrongHost.stderr, /not the allowed development host/);
  const pooled = await run('restore.sh', {
    ...common(2, key),
    ...dstEnv,
    DATABASE_URL_UNPOOLED: urlOf(names.dst).replace(
      '127.0.0.1',
      'ep-x-pooler.neon.tech',
    ),
  });
  assert.match(pooled.stderr, /pooled/);
  const badKey = await run('restore.sh', {
    ...common(2, key),
    ...dstEnv,
    OBJECT_KEY: '../../etc/passwd',
  });
  assert.match(badKey.stderr, /OBJECT_KEY has an unexpected shape/);
  const badUrl = await run('restore.sh', {
    ...common(2, key),
    ...dstEnv,
    CALLBACK_URL: 'https://evil.example.com/steal',
  });
  assert.match(badUrl.stderr, /CALLBACK_URL/);
  const mismatch = await run('restore.sh', {
    ...common(2, key),
    ...dstEnv,
    EXPECTED_SHA256: 'a'.repeat(64),
  });
  assert.notEqual(mismatch.status, 0);
  const failedReport = reports.findLast(
    (r) => r.kind === 'restore' && r.status === 'FAILED',
  );
  assert.match(failedReport.error, /SHA-256 differs/);
  assert.deepEqual(
    (
      await query(
        names.dst,
        "select name from counters where name = 'only-in-target'",
      )
    ).length,
    1,
    'target untouched by refused restores',
  );
  console.log(
    'ok  refusals: wrong host, pooled URL, bad key, bad callback, checksum mismatch',
  );

  // 3. Corrupted file: checksum matches the corrupted bytes, but it is not a readable archive
  const corruptKey = `uploads/${randomUUID()}.dump`;
  const corrupt = Buffer.concat([
    file.subarray(0, 200),
    Buffer.from('garbage-garbage'),
  ]);
  mkdirSync(join(store, 'uploads'), { recursive: true });
  writeFileSync(join(store, corruptKey), corrupt);
  const bad = await run('restore.sh', {
    ...common(3, corruptKey),
    ...dstEnv,
    EXPECTED_SHA256: createHash('sha256').update(corrupt).digest('hex'),
  });
  assert.notEqual(bad.status, 0);
  assert.equal(
    (
      await query(
        names.dst,
        "select name from counters where name = 'only-in-target'",
      )
    ).length,
    1,
    'target untouched by a corrupt archive',
  );
  console.log('ok  corrupt archive refused, target untouched');

  // 4. Restore
  const restore = await run('restore.sh', { ...common(4, key), ...dstEnv });
  assert.equal(restore.status, 0, restore.stderr + restore.stdout);
  const restored = reports.find(
    (r) => r.kind === 'restore' && r.status === 'COMPLETED',
  );
  assert(
    restored?.validation.tables >= 20 && restored.validation.migrations >= 1,
  );
  const rows = await query(
    names.dst,
    'select name, seq from counters order by name',
  );
  assert.deepEqual(
    rows.map((r) => r.name),
    ['selftest'],
    'restored data replaced the target',
  );
  assert.equal(Number(rows[0].seq), 42);
  const src = await query(
    names.src,
    "select count(*)::int n from information_schema.tables where table_schema in ('public','catalog')",
  );
  const dst = await query(
    names.dst,
    "select count(*)::int n from information_schema.tables where table_schema in ('public','catalog')",
  );
  assert.equal(dst[0].n, src[0].n, 'same tables');
  const migrations = await query(
    names.dst,
    'select count(*)::int n from drizzle.__drizzle_migrations',
  );
  assert(migrations[0].n >= 1);
  console.log(
    `ok  restore: ${dst[0].n} tables, ${migrations[0].n} migrations, validation ${JSON.stringify(restored.validation)}`,
  );

  // Drizzle accepts the restored database: its migrator finds nothing left to apply.
  const again = execFileSync('node', ['dist/scripts/migrate.js'], {
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: urlOf(names.dst),
      DATABASE_URL_UNPOOLED: urlOf(names.dst),
    },
    encoding: 'utf8',
  });
  assert.match(again, /Migrations applied/);
  const ids = await query(
    names.dst,
    "select seq from counters where name = 'selftest'",
  );
  assert.equal(
    Number(ids[0].seq),
    42,
    're-running migrations left the data alone',
  );
  console.log('ok  Drizzle migrator accepts the restored database');

  // 5. No secret in anything reported
  const text =
    JSON.stringify(reports) +
    backup.stdout +
    backup.stderr +
    restore.stdout +
    restore.stderr;
  assert(
    !text.includes(SECRET) && !/postgres(ql)?:\/\/[^\s"]*@/.test(text),
    'no secret or connection string leaked',
  );
  console.log('ok  no secrets in reports or output');
} catch (error) {
  failed = error;
} finally {
  server.close();
  rmSync(store, { recursive: true, force: true });
  for (const db of Object.values(names))
    await main.query(`drop database if exists "${db}" with (force)`);
  await main.end();
}
if (failed) {
  console.error(failed);
  process.exit(1);
}
console.log('Self-test passed');
