import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { inject } from 'vitest';
import { TEST_DATABASE_PREFIX } from './support/test-database.js';

/**
 * Gives this test file a database of its own on the test server, with every
 * migration applied. It runs before the test file imports AppModule, and
 * ConfigModule never lets .env override a variable already set, so the
 * DATABASE_URL in a developer's .env is never used.
 */
const admin = new URL(inject('adminUrl'));
const name = `${TEST_DATABASE_PREFIX}${randomUUID().replaceAll('-', '').slice(0, 8)}`;

const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
await client.query(`create database "${name}"`);
await client.end();

const url = new URL(admin.toString());
url.pathname = `/${name}`;
process.env.DATABASE_URL = url.toString();
process.env.DATABASE_URL_UNPOOLED = url.toString();

const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
await migrate(drizzle(pool), {
  migrationsFolder: `${import.meta.dirname}/../../drizzle`,
});
await pool.end();
