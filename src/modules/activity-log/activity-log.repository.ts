import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { activityLog } from '../../database/schema/system.js';
import type { ActivityLog } from './schemas/activity-log.schema.js';

/** An entry to save; `createdAt` is set on insert. */
export type ActivityLogInput = Omit<ActivityLog, 'createdAt'>;

/** Filters of the admin activity log. */
export interface ActivityLogQuery {
  customerId?: number;
  permission?: string;
  createdFrom?: Date;
  createdTo?: Date;
  /** Part of the summary or the route. */
  q?: string;
}

/** PostgreSQL access for the admin activity log. */
@Injectable()
export class ActivityLogRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(entry: ActivityLogInput): Promise<void> {
    await this.db.insert(activityLog).values(entry);
  }

  /** The entry, or null when there is none with the id. */
  async findById(activityLogId: number): Promise<ActivityLog | null> {
    const [entry] = await this.db
      .select()
      .from(activityLog)
      .where(eq(activityLog.activityLogId, activityLogId));
    return entry ?? null;
  }

  /** Deletes every entry and returns how many there were. */
  async deleteAll(): Promise<number> {
    const removed = await this.db
      .delete(activityLog)
      .returning({ id: activityLog.activityLogId });
    return removed.length;
  }

  /** A page of entries, newest first. */
  async findPage(
    query: ActivityLogQuery,
    page: PageRequest,
  ): Promise<Page<ActivityLog>> {
    const filters: (SQL | undefined)[] = [];
    if (query.customerId !== undefined) {
      filters.push(eq(activityLog.customerId, query.customerId));
    }
    if (query.permission) {
      filters.push(eq(activityLog.permission, query.permission));
    }
    if (query.createdFrom) {
      filters.push(gte(activityLog.createdAt, query.createdFrom));
    }
    if (query.createdTo) {
      filters.push(lte(activityLog.createdAt, query.createdTo));
    }
    if (query.q) {
      const text = containsPattern(query.q);
      filters.push(
        or(ilike(activityLog.summary, text), ilike(activityLog.route, text)),
      );
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(activityLog)
        .where(where)
        .orderBy(desc(activityLog.activityLogId))
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(activityLog).where(where),
    ]);
    return { items, totalCount: total.value };
  }
}
