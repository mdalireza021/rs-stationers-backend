import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { ActivityLog } from './schemas/activity-log.schema.js';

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

/** MongoDB access for the admin activity log. */
@Injectable()
export class ActivityLogRepository {
  constructor(
    @InjectModel(ActivityLog.name) private readonly entries: Model<ActivityLog>,
  ) {}

  async insert(entry: ActivityLogInput): Promise<void> {
    await this.entries.create(entry);
  }

  /** A page of entries, newest first. */
  async findPage(
    query: ActivityLogQuery,
    page: PageRequest,
  ): Promise<Page<ActivityLog>> {
    const filter: QueryFilter<ActivityLog> = {};
    if (query.customerId !== undefined) filter.customerId = query.customerId;
    if (query.permission) filter.permission = query.permission;
    if (query.createdFrom || query.createdTo) {
      filter.createdAt = {
        ...(query.createdFrom ? { $gte: query.createdFrom } : {}),
        ...(query.createdTo ? { $lte: query.createdTo } : {}),
      };
    }
    if (query.q) {
      const text = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [{ summary: text }, { route: text }];
    }
    const [items, totalCount] = await Promise.all([
      this.entries
        .find(filter)
        .sort({ activityLogId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<ActivityLog[]>()
        .exec(),
      this.entries.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }
}
