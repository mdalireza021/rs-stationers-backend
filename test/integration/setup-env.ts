import { randomUUID } from 'node:crypto';
import { inject } from 'vitest';
import { TEST_DATABASE_PREFIX } from './support/test-database.js';

/**
 * Points this test file at a database of its own on the throwaway replica
 * set. It runs before the test file imports AppModule, and ConfigModule never
 * lets .env override a variable already set, so the MONGODB_URI in a
 * developer's .env is never used.
 */
const uri = new URL(inject('mongoUri'));
uri.pathname = `/${TEST_DATABASE_PREFIX}${randomUUID().slice(0, 8)}`;
process.env.MONGODB_URI = uri.toString();
