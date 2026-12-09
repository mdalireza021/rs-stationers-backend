import pg from 'pg';
import type { TestProject } from 'vitest/node';
import {
  TEST_DATABASE_PREFIX,
  adminDatabaseUrl,
} from './support/test-database.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The PostgreSQL server every integration test file creates its database on. */
    adminUrl: string;
  }
}

/**
 * Integration tests need a real PostgreSQL server (concurrent transactions
 * cannot be tested in-process): TEST_DATABASE_URL, default
 * postgresql://localhost:5432/postgres. Each test file creates and drops a
 * database of its own on it, named `rs_int_*`; leftovers of an interrupted
 * run are dropped here.
 */
export default async function setup(project: TestProject) {
  const url = adminDatabaseUrl();
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      `Integration tests need PostgreSQL at TEST_DATABASE_URL (default postgresql://localhost:5432/postgres)`,
      { cause: error },
    );
  }
  await dropTestDatabases(client);
  await client.end();
  project.provide('adminUrl', url);

  return async () => {
    const closing = new pg.Client({ connectionString: url });
    await closing.connect();
    await dropTestDatabases(closing);
    await closing.end();
  };
}

/** Drops every `rs_int_*` database: this run's, once it ends, or an earlier run's. */
async function dropTestDatabases(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ datname: string }>(
    'select datname from pg_database where datname like $1',
    [`${TEST_DATABASE_PREFIX}%`],
  );
  for (const { datname } of rows) {
    await client.query(`drop database if exists "${datname}" with (force)`);
  }
}
