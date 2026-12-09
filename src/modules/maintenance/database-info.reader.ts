import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';

/** What the system information shows of PostgreSQL: no address or credentials. */
export interface DatabaseInfo {
  postgresVersion: string;
  /** The app's tables with their estimated row counts, by name. */
  tables: { name: string; rows: number }[];
}

/** Reads `DatabaseInfo` from the shared database. */
@Injectable()
export class DatabaseInfoReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** @throws ServiceUnavailableException when PostgreSQL does not answer. */
  async read(): Promise<DatabaseInfo> {
    try {
      const version = rowsOf<{ version: string }>(
        await this.db.execute(
          sql`select current_setting('server_version') as version`,
        ),
      );
      const tables = rowsOf<{ name: string; rows: number }>(
        await this.db.execute(
          sql`select relname as name, n_live_tup::int as rows
              from pg_stat_user_tables
              where schemaname = current_schema()
                and relname <> '__drizzle_migrations'
              order by relname`,
        ),
      );
      return {
        postgresVersion: String(version[0]?.version ?? ''),
        tables,
      };
    } catch {
      throw new ServiceUnavailableException({
        message: 'The database is not connected',
        errors: ['Try again in a moment'],
      });
    }
  }
}

/** The rows of a raw query's result, whichever driver ran it. */
function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return (result as { rows?: T[] }).rows ?? [];
}
